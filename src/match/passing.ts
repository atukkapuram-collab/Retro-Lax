/**
 * Passing math (PRD §2.3). Pure functions: no state, no canvas.
 *
 * Gesture: touch the teammate, pull back like a slingshot, release.
 *   aimPoint = receiver − pull × LEAD_YD_PER_PX   (pull back behind a cutter → lead them forward)
 *   speed    = lerp(LOB_SPEED, FLAT_SPEED, pull01) (short pull = soft lob, long pull = flat bullet)
 * The arc is solved so the ball arrives at the aim point at catch height. Slow passes come out
 * as high lobs and fast ones as flat lines.
 */
import { BALL, PASS } from '../data/balance';
import { add, clamp, clamp01, dist, len, lerp, limit, rating01, scale, sub, type Vec, type Vec3 } from '../core/vec';

/** `pull` is the drag vector in canvas px (from gesture start to finger). */
export function passAimPoint(receiverPos: Vec, pull: Vec): Vec {
  const lead = limit(scale(pull, -PASS.LEAD_YD_PER_PX), PASS.MAX_LEAD_YD);
  return add(receiverPos, lead);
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
