/**
 * Passing math (PRD §2.3). Pure functions: no state, no canvas.
 *
 * Gesture: press anywhere on the right side, pull back like a slingshot, release.
 *   aimPoint = passer − pull direction × MAX_THROW_YD × pull01 (pull left → throw right, toward the goal)
 *   speed    = lerp(LOB_SPEED, FLAT_SPEED, pull01)             (longer pull = farther and harder)
 * Nobody is picked by hand: the teammate who can best reach the aim point goes for it.
 * The arc is solved so the ball arrives at the aim point at catch height. Slow passes come out
 * as high lobs and fast ones as flat lines.
 */
import { BALL, PASS } from '../data/balance';
import { add, clamp, clamp01, dist, len, lerp, norm, rating01, scale, sub, type Vec, type Vec3 } from '../core/vec';

/** Where the ball should come down. `pull` is the drag in canvas px, turned to field directions. */
/** `range` = how far a full pull goes: goalies throw farther. */
export function passAimPoint(from: Vec, pull: Vec, range: number = PASS.MAX_THROW_YD): Vec {
  return add(from, scale(norm(pull), -range * passPull01(pull)));
}

/** The teammate closest to the aim point, counting where a runner will be when the ball gets there. */
export function pickReceiver<T extends { pos: Vec; vel: Vec }>(mates: T[], target: Vec, flightTime: number): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const p of mates) {
    const d = Math.min(dist(p.pos, target), dist(add(p.pos, scale(p.vel, flightTime)), target));
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

export function passPull01(pull: Vec): number {
  return clamp01(len(pull) / PASS.MAX_PULL_PX);
}

export function passSpeed(pull01: number, accuracy: number): number {
  return lerp(PASS.LOB_SPEED, PASS.FLAT_SPEED, clamp01(pull01)) * (1 + PASS.ACCURACY_SPEED_BONUS * rating01(accuracy));
}

export interface PassTrajectory {
  vel: Vec;
  vz: number;
  time: number;
}

/** Ground speed is constant; vz is chosen so the ball is at zEnd exactly when it reaches `to`. */
export function solvePassTrajectory(from: Vec, z0: number, to: Vec, zEnd: number, horizSpeed: number): PassTrajectory {
  const time = Math.max(PASS.MIN_FLIGHT_TIME, dist(from, to) / horizSpeed);
  const vel = scale(sub(to, from), 1 / time);
  const vz = (zEnd - z0) / time + (BALL.GRAVITY * time) / 2;
  return { vel, vz, time };
}

export function trajectoryPoint(from: Vec, z0: number, vel: Vec, vz: number, t: number): Vec3 {
  return { x: from.x + vel.x * t, y: from.y + vel.y * t, z: z0 + vz * t - 0.5 * BALL.GRAVITY * t * t };
}

export function trajectoryApex(z0: number, vz: number): number {
  return vz > 0 ? z0 + (vz * vz) / (2 * BALL.GRAVITY) : z0;
}

/** Radius (yd) of random error added to the aim point. */
export function passErrorRadius(accuracy: number, pull01: number): number {
  return PASS.ERROR_BASE_YD * lerp(PASS.ERROR_AT_1, PASS.ERROR_AT_10, rating01(accuracy)) * (0.5 + clamp01(pull01));
}

/**
 * Catch roll. `missBy` is the closest the ball came to the receiver (yd), `speed` the ball's
 * ground speed.
 */
export function catchChance(missBy: number, speed: number, stickSkill: number): number {
  const p =
    PASS.CATCH_BASE +
    PASS.CATCH_STICK_BONUS * rating01(stickSkill) -
    PASS.CATCH_DIST_PENALTY * missBy -
    PASS.CATCH_SPEED_PENALTY * Math.max(0, speed - PASS.CATCH_COMFORT_SPEED);
  return clamp(p, PASS.CATCH_MIN, PASS.CATCH_MAX);
}

/** One roll per defender per pass, when the ball comes within their stick reach. */
export function interceptChance(defense: number): number {
  return lerp(PASS.INTERCEPT_AT_1, PASS.INTERCEPT_AT_10, rating01(defense));
}
