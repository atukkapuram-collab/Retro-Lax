/**
 * On-ball defense: how much space to give, when to poke, and whether a poke lands.
 * Pure functions, so the feel can be tuned and tested without a match.
 *
 * The idea is a mind game. A defender gives ground, guards the middle and waits for a mistake.
 * Carelessness fills their `exposure`; when it's full they wind up (visible) and then poke.
 */
import { CHECK, DEFENDER } from '../../data/balance';
import { add, clamp, dot, len, lerp, norm, rating01, scale, sub, type Vec } from '../../core/vec';
import { GOAL_CENTER, distToGoal } from '../field';

/** Space to give the carrier: less near the goal, and they step up on anyone standing around. */
export function cushion(carrierPos: Vec, speed01: number): number {
  if (speed01 < CHECK.STILL_SPEED) return DEFENDER.STEP_UP_DIST;
  return distToGoal(carrierPos) < DEFENDER.TIGHTEN_RANGE ? DEFENDER.CUSHION_NEAR : DEFENDER.CUSHION_FAR;
}

/** Goal-side of the carrier and shaded to the inside, so the open path is out wide. */
export function containTarget(carrierPos: Vec, dist: number): Vec {
  const goalSide = add(carrierPos, scale(norm(sub(GOAL_CENTER, carrierPos)), dist));
  const inside = clamp((GOAL_CENTER.x - carrierPos.x) / DEFENDER.SHADE_FULL_AT, -1, 1);
  return { x: goalSide.x + inside * DEFENDER.SHADE_YD, y: goalSide.y };
}

export interface CarrierRead {
  vel: Vec;
  /** 0 = standing still, 1 = full speed. */
  speed01: number;
  /** From the carrier to the defender. */
  toDefender: Vec;
  shooting: boolean;
}

export const isStill = (r: CarrierRead): boolean => r.speed01 < CHECK.STILL_SPEED;
export const isHeadOn = (r: CarrierRead): boolean =>
  !isStill(r) && len(r.toDefender) > 1e-6 && dot(norm(r.vel), norm(r.toDefender)) > CHECK.HEAD_ON_COS;

/** How fast a nearby defender loses patience, per second. At 1 they poke. */
export function carelessRate(r: CarrierRead): number {
  const base = isStill(r) ? CHECK.RATE_STILL : isHeadOn(r) ? CHECK.RATE_HEAD_ON : CHECK.RATE_MOVING;
  return base + (r.shooting ? CHECK.RATE_SHOOTING : 0);
}

/** `exposed` = the carrier just wasted a dodge. */
export function pokeChance(r: CarrierRead, defense: number, stickSkill: number, exposed: boolean): number {
  let p = lerp(CHECK.HIT_AT_1, CHECK.HIT_AT_10, rating01(defense)) - CHECK.STICK_SKILL_SAVE * rating01(stickSkill);
  if (isStill(r) || r.shooting) p *= CHECK.HIT_STILL_MULT;
  else if (!isHeadOn(r)) p *= CHECK.HIT_MOVING_MULT;
  if (exposed) p *= CHECK.HIT_EXPOSED_MULT;
  return clamp(p, CHECK.HIT_MIN, CHECK.HIT_MAX);
}

/** Is this defender in the way of a shot? */
export function inShotLane(defender: Vec, shooter: Vec): boolean {
  const to = sub(defender, shooter);
  const d = len(to);
  return d > 1e-6 && d <= CHECK.BLOCK_RANGE && dot(scale(to, 1 / d), norm(sub(GOAL_CENTER, shooter))) >= CHECK.BLOCK_COS;
}

export function blockChance(defense: number): number {
  return lerp(CHECK.BLOCK_AT_1, CHECK.BLOCK_AT_10, rating01(defense));
}

/** Has the carrier got past them toward the goal? */
export function isBeaten(defender: Vec, carrier: Vec): boolean {
  return distToGoal(carrier) + DEFENDER.BEATEN_BY < distToGoal(defender);
}
