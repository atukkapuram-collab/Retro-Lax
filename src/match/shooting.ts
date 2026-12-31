/**
 * Shooting math (PRD §2.4). Pure functions: no state, no canvas.
 *
 * Aim is a point on the goal face (u across, h up). On release the aim is scattered inside
 * the accuracy circle; the final point decides the result: on frame (goalie gets a save
 * roll), post (rebound) or wide. Shot type comes from the aimed height.
 */
import { FIELD, SHOT } from '../data/balance';
import type { Rng } from '../core/rng';
import { add, clamp, clamp01, dist, dist3, lerp, lerp3, norm, perp, rating01, scale, sub, type Vec, type Vec3 } from '../core/vec';
import type { FacePoint, ShotOutcome, ShotPath, ShotType } from './entities';
import { GOAL_CENTER, GOAL_HALF_WIDTH, GOAL_LINE_Y } from './field';

export { inShootingRange } from './field';

/** Keeps touch and drag aim inside the posts, so a finger just off the goal still shoots at it. */
export function clampDragAim(f: FacePoint): FacePoint {
  return { u: clamp(f.u, -SHOT.DRAG_MAX_U, SHOT.DRAG_MAX_U), h: clamp(f.h, SHOT.DRAG_MIN_H, SHOT.DRAG_MAX_H) };
}

/** Drag started away from the goal view (canvas px) → reticle. It moves the same way as the finger. */
export function dragToAim(dx: number, dy: number): FacePoint {
  return clampDragAim({ u: dx / SHOT.AIM_PX_PER_U, h: SHOT.AIM_DEFAULT_H - dy / SHOT.AIM_PX_PER_H });
}

/** Moves a drag's start along once the finger passes the aim limits, so turning back re-aims at once. */
export function anchorDrag(start: Vec, cur: Vec): Vec {
  const x = SHOT.DRAG_MAX_U * SHOT.AIM_PX_PER_U;
  const up = (SHOT.DRAG_MAX_H - SHOT.AIM_DEFAULT_H) * SHOT.AIM_PX_PER_H;
  const down = (SHOT.AIM_DEFAULT_H - SHOT.DRAG_MIN_H) * SHOT.AIM_PX_PER_H;
  return { x: clamp(start.x, cur.x - x, cur.x + x), y: clamp(start.y, cur.y - down, cur.y + up) };
}

/** Power fills from TAP_POWER with real hold time: 1 = full, where it waits a moment, above 1 = overcharge. */
export function shotPower(holdRealTime: number): number {
  const t = Math.max(0, holdRealTime);
  const rate = (1 - SHOT.TAP_POWER) / SHOT.CHARGE_TIME;
  const over = Math.max(0, t - SHOT.CHARGE_TIME - SHOT.FULL_HOLD_TIME);
  return Math.min(SHOT.MAX_CHARGE, SHOT.TAP_POWER + rate * Math.min(t, SHOT.CHARGE_TIME) + rate * over);
}

export interface SpreadInput {
  accuracy: number;
  power: number;
  /** 0 = standing still, 1 = full speed. */
  speed01: number;
  /** Number of defenders inside PRESSURE_RADIUS. */
  pressure: number;
}

/** Accuracy circle radius in yards on the goal face. */
export function spreadRadius(i: SpreadInput): number {
  const acc = lerp(SHOT.ACC_FACTOR_AT_1, SHOT.ACC_FACTOR_AT_10, rating01(i.accuracy));
  const over = Math.max(0, i.power - 1) / (SHOT.MAX_CHARGE - 1);
  return (
    SHOT.BASE_SPREAD *
    acc *
    (1 + SHOT.POWER_K * Math.min(Math.max(i.power, 0), 1) + SHOT.OVER_K * over) *
    (1 + SHOT.MOVE_K * clamp01(i.speed01)) *
    (1 + SHOT.PRESSURE_K * Math.max(0, i.pressure))
  );
}

/** Scatter the aim inside the accuracy circle. */
export function applySpread(aim: FacePoint, radiusYd: number, rng: Rng): FacePoint {
  const o = rng.pointInCircle(radiusYd);
  return { u: aim.u + o.x / GOAL_HALF_WIDTH, h: Math.max(0, aim.h + o.y / FIELD.GOAL_HEIGHT) };
}

export function classifyShotType(aimH: number): ShotType {
  if (aimH < SHOT.BOUNCE_MAX_H) return 'BOUNCE';
  if (aimH < SHOT.SIDEARM_MAX_H) return 'SIDEARM';
  return 'OVERHAND';
}

export function classifyOutcome(f: FacePoint): ShotOutcome {
  const uy = Math.abs(f.u) * GOAL_HALF_WIDTH;
  const hy = f.h * FIELD.GOAL_HEIGHT;
  if (uy < GOAL_HALF_WIDTH && hy < FIELD.GOAL_HEIGHT) return 'ON_FRAME';
  if (uy <= GOAL_HALF_WIDTH + SHOT.POST_BAND && hy <= FIELD.GOAL_HEIGHT + SHOT.POST_BAND) return 'POST';
  return 'WIDE';
}

/** Distance in yards between two goal-face points. */
export function faceDistance(a: FacePoint, b: FacePoint): number {
  return Math.hypot((a.u - b.u) * GOAL_HALF_WIDTH, (a.h - b.h) * FIELD.GOAL_HEIGHT);
}

export function clampToFrame(f: FacePoint): FacePoint {
  return { u: clamp(f.u, -1, 1), h: clamp01(f.h) };
}

export function shotSpeed(power: number, shotPowerRating: number, type: ShotType): number {
  return (
    lerp(SHOT.MIN_SPEED, SHOT.MAX_SPEED, clamp01(power)) *
    lerp(SHOT.SHOT_POWER_AT_1, SHOT.SHOT_POWER_AT_10, rating01(shotPowerRating)) *
    SHOT.TYPE_SPEED[type]
  );
}

export function faceToWorld(f: FacePoint): Vec3 {
  return { x: GOAL_CENTER.x + f.u * GOAL_HALF_WIDTH, y: GOAL_LINE_Y, z: f.h * FIELD.GOAL_HEIGHT };
}

/**
 * Where `point` (e.g. the goalie) appears on the goal face from the shooter's eye: the u where
 * the line shooter→point crosses the goal line.
 */
export function projectToFace(shooter: Vec, point: Vec): number {
  const toGoal = shooter.y - GOAL_LINE_Y;
  const toPoint = shooter.y - point.y;
  if (toPoint < 0.3 || toGoal < 0.3) return clamp((point.x - GOAL_CENTER.x) / GOAL_HALF_WIDTH, -1.5, 1.5);
  const x = shooter.x + (point.x - shooter.x) * (toGoal / toPoint);
  return clamp((x - GOAL_CENTER.x) / GOAL_HALF_WIDTH, -1.5, 1.5);
}

/** `curveSign` picks which way a sidearm shot bows. */
export function buildShotPath(start: Vec3, final: FacePoint, type: ShotType, speed: number, curveSign: number): ShotPath {
  const end = faceToWorld(final);
  const s2: Vec = { x: start.x, y: start.y };
  const e2: Vec = { x: end.x, y: end.y };
  let bounce: Vec3 | null = null;
  let length: number;
  let split = 1;
  if (type === 'BOUNCE') {
    const back = norm(sub(s2, e2));
    const bp = add(e2, scale(back, Math.min(SHOT.BOUNCE_DIST, dist(s2, e2) * 0.5)));
    bounce = { x: bp.x, y: bp.y, z: 0 };
    const l1 = dist3(start, bounce);
    const l2 = dist3(bounce, end);
    length = l1 + l2;
    split = length > 0 ? l1 / length : 0.5;
  } else {
    length = dist3(start, end);
  }
  return {
    start,
    bounce,
    end,
    split,
    duration: Math.max(0.05, length / speed),
    curve: type === 'SIDEARM' ? SHOT.SIDEARM_CURVE_YD * curveSign : 0,
    arc: type === 'OVERHAND' ? SHOT.OVERHAND_ARC_YD : 0,
  };
}

/** Ball position along the shot, t = 0..1. */
export function shotPathPoint(path: ShotPath, t: number): Vec3 {
  const tt = clamp01(t);
  let p: Vec3;
  if (path.bounce && path.split > 0 && path.split < 1) {
    p = tt < path.split ? lerp3(path.start, path.bounce, tt / path.split) : lerp3(path.bounce, path.end, (tt - path.split) / (1 - path.split));
  } else {
    p = lerp3(path.start, path.end, tt);
  }
  const bow = Math.sin(Math.PI * tt);
  if (path.curve !== 0) {
    const n = perp(norm({ x: path.end.x - path.start.x, y: path.end.y - path.start.y }));
    p = { x: p.x + n.x * bow * path.curve, y: p.y + n.y * bow * path.curve, z: p.z };
  }
  if (path.arc !== 0) p = { ...p, z: p.z + bow * path.arc };
  return p;
}
