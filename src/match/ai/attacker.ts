/**
 * Team B's ball carrier while you play defense: drive, dodge, pass or shoot.
 * Every dodge and shot has a visible tell, so there's always something to read and answer.
 */
import { ATTACK } from '../../data/balance';
import type { Rng } from '../../core/rng';
import { add, dist, dot, len, norm, scale, sub, type Vec } from '../../core/vec';
import type { Player } from '../entities';
import { GOAL_CENTER, aroundCrease, distToGoal, inShootingRange } from '../field';
import { inShotLane } from './checks';

export interface AttackBrain {
  /** Which way they lean while driving. */
  side: 1 | -1;
  /** Seconds until they try a dodge on a defender in front of them. */
  patience: number;
  /** The plant before a dodge: your cue. */
  tell: { time: number; dir: Vec } | null;
  burst: { time: number; dir: Vec } | null;
  /** Winding up a shot. */
  windup: number | null;
  shootFrom: number;
  /** Seconds since an open teammate caught their eye. */
  looking: number;
  passWait: number;
}

export interface AttackRead {
  carrier: Player;
  /** Whoever is guarding them. */
  onBall: Player | null;
  defenders: Player[];
  teammates: Player[];
  /** The player a slide just left open. */
  leftOpenId: string | null;
  /** The defender is bodying them up. */
  bodied: boolean;
  /** The defender missed a check or is out of the play. */
  offBalance: boolean;
  shotClock: number;
}

export interface AttackPlan {
  /** Direction to run, length = share of top speed. */
  move: Vec;
  shoot: boolean;
  passTo: Player | null;
  /** They rolled off your body check this instant. */
  rolled: boolean;
}

export function createAttackBrain(rng: Rng): AttackBrain {
  return {
    side: rng.chance(0.5) ? 1 : -1,
    patience: rng.range(ATTACK.PATIENCE_MIN, ATTACK.PATIENCE_MAX),
    tell: null,
    burst: null,
    windup: null,
    shootFrom: rng.range(ATTACK.SHOOT_FROM_MIN, ATTACK.SHOOT_FROM_MAX),
    looking: 0,
    passWait: rng.range(ATTACK.PASS_WAIT_MIN, ATTACK.PASS_WAIT_MAX),
  };
}

const isOpen = (p: Player, defenders: Player[]): boolean => defenders.every((d) => dist(d.pos, p.pos) > ATTACK.OPEN_DIST);

export function stepAttack(b: AttackBrain, r: AttackRead, rng: Rng, dt: number): AttackPlan {
  const c = r.carrier;
  const plan: AttackPlan = { move: { x: 0, y: 0 }, shoot: false, passTo: null, rolled: false };
  const goalward = norm(sub(aroundCrease(c.pos, GOAL_CENTER, c.radius), c.pos));
  const across = { x: -goalward.y * b.side, y: goalward.x * b.side };

  if (b.windup !== null) {
    b.windup -= dt;
    plan.move = scale(goalward, ATTACK.WINDUP_SPEED);
    plan.shoot = b.windup <= 0;
    if (plan.shoot) b.windup = null;
    return plan;
  }
  if (b.tell) {
    b.tell.time -= dt;
    plan.move = scale(goalward, ATTACK.TELL_SPEED);
    if (b.tell.time <= 0) {
      b.burst = { time: ATTACK.BURST_TIME, dir: b.tell.dir };
      b.tell = null;
      plan.rolled = r.bodied;
    }
    return plan;
  }
  if (b.burst) {
    b.burst.time -= dt;
    plan.move = b.burst.dir;
    if (b.burst.time <= 0) b.burst = null;
    return plan;
  }

  // Shoot: close enough with nobody in the way, or out of time.
  const laneBlocked = r.defenders.some((d) => d.stun <= 0 && inShotLane(d.pos, c.pos));
  const desperate = r.shotClock < ATTACK.DESPERATE_CLOCK;
  if (inShootingRange(c.pos) && (r.shotClock < ATTACK.LAST_GASP_CLOCK || (!laneBlocked && (desperate || distToGoal(c.pos) < b.shootFrom)))) {
    b.windup = ATTACK.WINDUP;
    return plan;
  }

  // Pass: to the player a slide left, or out of trouble.
  const slidOff = r.teammates.find((t) => t.id === r.leftOpenId && isOpen(t, r.defenders));
  b.looking = slidOff ? b.looking + dt : 0;
  b.passWait -= dt * (r.bodied ? ATTACK.BODIED_PASS_RUSH : 1);
  if (slidOff && b.looking > ATTACK.SEE_OPEN) plan.passTo = slidOff;
  else if (b.passWait <= 0 && !desperate) {
    const open = r.teammates.filter((t) => isOpen(t, r.defenders) && dist(t.pos, c.pos) > ATTACK.MIN_PASS);
    if (open.length) plan.passTo = rng.pick(open);
    b.passWait = rng.range(ATTACK.PASS_WAIT_MIN, ATTACK.PASS_WAIT_MAX);
  }
  if (plan.passTo) return plan;

  // Drive, and dodge when somebody is in front.
  const d = r.onBall;
  const toD = d ? sub(d.pos, c.pos) : null;
  const inFront = !!d && !!toD && d.stun <= 0 && len(toD) < ATTACK.ENGAGE_DIST && dot(norm(toD), goalward) > 0.3;
  if (inFront && toD) {
    if (r.offBalance) {
      // You missed: straight past, no warning.
      b.burst = { time: ATTACK.BURST_TIME, dir: dodgeDir(goalward, toD, 1) };
    } else {
      b.patience -= dt;
      if (b.patience <= 0) {
        // Usually around the side you've left open, sometimes the other way to keep you honest.
        b.tell = { time: r.bodied ? ATTACK.ROLL_TELL : ATTACK.TELL, dir: dodgeDir(goalward, toD, rng.chance(ATTACK.OPEN_SIDE_SHARE) ? 1 : -1) };
        b.patience = rng.range(ATTACK.PATIENCE_MIN, ATTACK.PATIENCE_MAX);
        b.side = b.side === 1 ? -1 : 1;
      }
    }
    plan.move = scale(norm(add(scale(goalward, 0.45), across)), ATTACK.PROBE_SPEED);
  } else {
    // Nobody in front: jog it in, or go hard once they've got a step near the goal.
    const free = distToGoal(c.pos) < ATTACK.SHOOT_FROM_MAX * 2;
    plan.move = scale(norm(add(goalward, scale(across, 0.25))), free ? 1 : ATTACK.DRIVE_SPEED);
  }
  return plan;
}

/** Past the defender: `way` 1 = the side they aren't on. */
function dodgeDir(goalward: Vec, toD: Vec, way: 1 | -1): Vec {
  const right = { x: -goalward.y, y: goalward.x };
  const open = dot(toD, right) > 0 ? -1 : 1;
  return norm(add(goalward, scale(right, open * way * 1.1)));
}

/** Where they shoot: usually a corner, sometimes just at the net. */
export function pickShot(rng: Rng): { u: number; h: number } {
  const side = rng.chance(0.5) ? 1 : -1;
  if (rng.chance(ATTACK.CORNER_SHARE)) return { u: side * rng.range(0.6, 0.85), h: rng.chance(0.6) ? rng.range(0.7, 0.88) : rng.range(0.1, 0.25) };
  return { u: side * rng.range(0, 0.6), h: rng.range(0.15, 0.85) };
}
