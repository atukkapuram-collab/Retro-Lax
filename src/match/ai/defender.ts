/**
 * Defender AI (PRD §3.6, M1 subset): man-to-man, goal-side, pressing the ball carrier.
 * Defenders react to where things were `reaction` seconds ago, so they lag behind cuts.
 * No checks in M1 (those arrive in M2).
 */
import { DEFENDER, DIFFICULTY } from '../../data/balance';
import { add, lerp, lerpV, limit, norm, rating01, scale, sub, type Vec } from '../../core/vec';
import { GOAL_CENTER } from '../field';

/** Remembers recent positions (by sim time) so AI can react with a delay. */
export class PositionHistory {
  private buf = new Map<string, { t: number; p: Vec }[]>();

  constructor(private maxAge: number) {}

  clear(): void {
    this.buf.clear();
  }

  push(id: string, p: Vec, t: number): void {
    let a = this.buf.get(id);
    if (!a) {
      a = [];
      this.buf.set(id, a);
    }
    a.push({ t, p: { x: p.x, y: p.y } });
    while (a.length > 2 && a[0].t < t - this.maxAge) a.shift();
  }

  /** Position at time now − delay (or the oldest/fallback if unknown). */
  delayed(id: string, delay: number, now: number, fallback: Vec): Vec {
    const e = this.entryAt(id, now - delay);
    return e ? e.p : fallback;
  }

  /** Average velocity over `window` seconds ending at now − delay. */
  delayedVel(id: string, delay: number, now: number, window = 0.1): Vec {
    const b = this.entryAt(id, now - delay);
    const a = this.entryAt(id, now - delay - window);
    if (!a || !b || b.t - a.t < 1e-6) return { x: 0, y: 0 };
    return scale(sub(b.p, a.p), 1 / (b.t - a.t));
  }

  private entryAt(id: string, t: number): { t: number; p: Vec } | null {
    const a = this.buf.get(id);
    if (!a || a.length === 0) return null;
    for (let i = a.length - 1; i >= 0; i--) if (a[i].t <= t) return a[i];
    return a[0];
  }
}

/**
 * Pursuit steering: match the man's (delayed) velocity and close the gap to the goal-side spot.
 * Straight-line runs get shadowed; sharp changes of direction beat the reaction delay.
 */
export function pursue(self: Vec, target: Vec, targetVel: Vec, topSpeed: number): Vec {
  return limit(add(targetVel, scale(sub(target, self), DEFENDER.CATCHUP_GAIN)), topSpeed);
}

export function defenderReaction(defense: number): number {
  return DIFFICULTY.defenderReaction * lerp(DEFENDER.REACTION_MULT_AT_1, DEFENDER.REACTION_MULT_AT_10, rating01(defense));
}

/** Goal-side of the man: tight on the ball carrier, a bit looser and sagging toward the ball otherwise. */
export function defenderTarget(manPos: Vec, manHasBall: boolean, ballPos: Vec): Vec {
  const toGoal = norm(sub(GOAL_CENTER, manPos));
  const t = add(manPos, scale(toGoal, manHasBall ? DEFENDER.PRESS_DIST : DEFENDER.MARK_DIST));
  return manHasBall ? t : lerpV(t, ballPos, DEFENDER.BALL_SAG);
}
