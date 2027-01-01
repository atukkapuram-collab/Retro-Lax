/**
 * Goalie AI (PRD §3.7). On the field the goalie plays an arc between the ball and the goal
 * center. On a shot, the goalie's stick/body point on the goal face waits out a reaction delay,
 * then slides toward where the ball will cross. The save roll uses how close it got.
 */
import { DIFFICULTY, FIELD, GOALIE, STOP } from '../../data/balance';
import { clamp, clamp01, lerp, rating01, sub, type Vec } from '../../core/vec';
import type { FacePoint, ShotType } from '../entities';
import { GOAL_CENTER, GOAL_HALF_WIDTH } from '../field';
import { faceDistance } from '../shooting';

export function goalieReactionDelay(goaltending: number): number {
  return DIFFICULTY.goalieReaction * lerp(GOALIE.REACTION_MULT_AT_1, GOALIE.REACTION_MULT_AT_10, rating01(goaltending));
}

/** Spot on the arc in front of the goal, on the line toward the ball. */
export function goalieHome(ball: Vec): Vec {
  const d = sub(ball, GOAL_CENTER);
  const max = (GOALIE.MAX_ARC_ANGLE_DEG * Math.PI) / 180;
  const ang = clamp(Math.atan2(d.x, d.y), -max, max); // 0 = straight out from the goal
  return { x: GOAL_CENTER.x + Math.sin(ang) * GOALIE.ARC_RADIUS, y: GOAL_CENTER.y + Math.cos(ang) * GOALIE.ARC_RADIUS };
}

/** Slide the goalie's face point toward the target at their reaction speed. */
export function stepFacePoint(face: FacePoint, target: FacePoint, dt: number, goaltending: number): FacePoint {
  const speed = lerp(GOALIE.REACT_SPEED_AT_1, GOALIE.REACT_SPEED_AT_10, rating01(goaltending));
  const dx = (target.u - face.u) * GOAL_HALF_WIDTH;
  const dy = (target.h - face.h) * FIELD.GOAL_HEIGHT;
  const d = Math.hypot(dx, dy);
  const step = speed * dt;
  if (d <= step || d < 1e-9) return { ...target };
  const k = step / d;
  return { u: face.u + (dx * k) / GOAL_HALF_WIDTH, h: face.h + (dy * k) / FIELD.GOAL_HEIGHT };
}

/** Your stick: moves toward a point, at most `dist` yards. */
export function stepStick(face: FacePoint, target: FacePoint, dist: number): FacePoint {
  const d = faceDistance(face, target);
  const k = d <= dist ? 1 : dist / d;
  return { u: lerp(face.u, target.u, k), h: lerp(face.h, target.h, k) };
}

/** The ring that shows where a shot is headed, `t` = 0..1 of the way in. The landing spot is always inside it. */
export function landingRing(final: FacePoint, blur: Vec, t: number): { at: FacePoint; radius: number } {
  const radius = lerp(STOP.RING_START, STOP.RING_END, clamp01(t));
  const off = (radius - STOP.RING_END) * 0.9;
  return { at: { u: final.u + (blur.x * off) / GOAL_HALF_WIDTH, h: final.h + (blur.y * off) / FIELD.GOAL_HEIGHT }, radius };
}

/** Whether your net stops it: nearly always when the ball is inside, sometimes off the rim. */
export function stickSaveChance(net: FacePoint, shot: FacePoint): number {
  const off = Math.max(
    (Math.abs(net.u - shot.u) * GOAL_HALF_WIDTH) / STOP.NET_HALF_W,
    (Math.abs(net.h - shot.h) * FIELD.GOAL_HEIGHT) / STOP.NET_HALF_H,
  );
  return STOP.SAVE_IN_NET * (1 - clamp01((off - 1) / (STOP.SAVE_RIM - 1)));
}

export interface SaveInput {
  face: FacePoint;
  shot: FacePoint;
  type: ShotType;
  goaltending: number;
}

export function isCorner(f: FacePoint): boolean {
  return Math.abs(f.u) >= GOALIE.CORNER_U && (f.h >= GOALIE.CORNER_H_HIGH || f.h <= GOALIE.CORNER_H_LOW);
}

export function saveChance(i: SaveInput): number {
  const d = faceDistance(i.face, i.shot);
  let p = lerp(GOALIE.SAVE_AT_BODY, 0, clamp01(d / GOALIE.REACH_YD));
  p *= lerp(GOALIE.RATING_SAVE_AT_1, GOALIE.RATING_SAVE_AT_10, rating01(i.goaltending));
  if (i.type === 'BOUNCE') p *= GOALIE.BOUNCE_MULT;
  if (isCorner(i.shot)) p *= GOALIE.CORNER_MULT;
  if (p > 0 && Math.sign(i.shot.u) === GOALIE.STICK_SIDE) p += GOALIE.STICK_SIDE_BONUS;
  return clamp(p, 0, GOALIE.MAX_SAVE);
}
