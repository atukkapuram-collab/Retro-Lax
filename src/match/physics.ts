import { BALL, MOVEMENT } from '../data/balance';
import { add, approachVec, len, lerp, limit, norm, rating01, scale, sub, vec, type Vec } from '../core/vec';
import type { Ball, Player } from './entities';

/** Top speed from the Speed rating, minus the cradling penalty for the ball carrier. */
export function maxSpeed(p: Player, carrying: boolean): number {
  const s = lerp(MOVEMENT.SPEED_AT_1, MOVEMENT.SPEED_AT_10, rating01(p.ratings.speed));
  return carrying ? s * (1 - MOVEMENT.CRADLE_PENALTY) : s;
}

/** Steering: head for `to` at `speed`, easing off near the end. */
export function arrive(from: Vec, to: Vec, speed: number): Vec {
  const d = sub(to, from);
  const l = len(d);
  if (l < MOVEMENT.AI_ARRIVE_DIST) return vec();
  return scale(d, (speed * Math.min(1, l / MOVEMENT.AI_SLOW_RADIUS)) / l);
}

/**
 * Momentum: velocity moves toward desiredVel at a rate that takes ACCEL_TIME to go from
 * standing to top speed (and the same to stop).
 */
export function stepPlayer(p: Player, dt: number, topSpeed: number): void {
  const desired = limit(p.desiredVel, topSpeed);
  const accel = topSpeed / MOVEMENT.ACCEL_TIME;
  p.vel = approachVec(p.vel, desired, accel * dt);
  p.pos = add(p.pos, scale(p.vel, dt));
  if (len(p.vel) > MOVEMENT.FACING_MIN_SPEED) p.facing = norm(p.vel);
}

/** Push overlapping bodies apart; the lighter body moves more. */
export function resolveCollisions(players: Player[]): void {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      let dx = b.pos.x - a.pos.x;
      let dy = b.pos.y - a.pos.y;
      let d = Math.hypot(dx, dy);
      const min = a.radius + b.radius;
      if (d >= min) continue;
      if (d < 1e-6) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const overlap = min - Math.min(d, min);
      const total = a.mass + b.mass;
      const pa = (overlap * b.mass) / total;
      const pb = (overlap * a.mass) / total;
      const nx = dx / d;
      const ny = dy / d;
      a.pos = { x: a.pos.x - nx * pa, y: a.pos.y - ny * pa };
      b.pos = { x: b.pos.x + nx * pb, y: b.pos.y + ny * pb };
    }
  }
}

/** Where the stick head (and a carried ball) is. */
export function carryPos(p: Player): Vec {
  return add(p.pos, scale(p.facing, BALL.CARRY_OFFSET));
}

/** Loose ball: gravity, bounces, then rolling friction. */
export function stepLooseBall(ball: Ball, dt: number): void {
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= BALL.GRAVITY * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (-ball.vz > BALL.MIN_BOUNCE_VZ) {
        ball.vz = -ball.vz * BALL.BOUNCE_RESTITUTION;
        ball.vel = scale(ball.vel, BALL.BOUNCE_GROUND_KEEP);
      } else {
        ball.vz = 0;
      }
    }
  }
  if (ball.z <= 0) {
    const s = len(ball.vel);
    const ns = Math.max(0, s - BALL.GROUND_FRICTION * dt);
    ball.vel = ns < BALL.ROLL_STOP_SPEED || s === 0 ? vec() : scale(ball.vel, ns / s);
  }
  ball.pos = add(ball.pos, scale(ball.vel, dt));
}
