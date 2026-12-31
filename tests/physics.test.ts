import { describe, expect, it } from 'vitest';
import { MOVEMENT } from '../src/data/balance';
import { len } from '../src/core/vec';
import { createBall } from '../src/match/entities';
import { maxSpeed, resolveCollisions, stepLooseBall, stepPlayer } from '../src/match/physics';
import { makePlayer } from './helpers';

const DT = 1 / 60;

describe('movement momentum', () => {
  it('reaches full speed in about ACCEL_TIME, not before', () => {
    const p = makePlayer();
    const top = maxSpeed(p, false);
    p.desiredVel = { x: top, y: 0 };
    const steps = Math.round(MOVEMENT.ACCEL_TIME / DT);
    for (let i = 0; i < steps - 3; i++) stepPlayer(p, DT, top);
    expect(len(p.vel)).toBeLessThan(top * 0.95);
    for (let i = 0; i < 4; i++) stepPlayer(p, DT, top);
    expect(len(p.vel)).toBeCloseTo(top, 5);
  });

  it('stops in about ACCEL_TIME', () => {
    const p = makePlayer();
    const top = maxSpeed(p, false);
    p.vel = { x: top, y: 0 };
    p.desiredVel = { x: 0, y: 0 };
    const steps = Math.round(MOVEMENT.ACCEL_TIME / DT) + 1;
    for (let i = 0; i < steps; i++) stepPlayer(p, DT, top);
    expect(len(p.vel)).toBe(0);
  });

  it('cradling slows the carrier and Speed rating matters', () => {
    const p = makePlayer();
    expect(maxSpeed(p, true)).toBeCloseTo(maxSpeed(p, false) * (1 - MOVEMENT.CRADLE_PENALTY));
    expect(maxSpeed(makePlayer({ speed: 10 }), false)).toBeGreaterThan(maxSpeed(makePlayer({ speed: 1 }), false));
  });

  it('collisions push overlapping players apart', () => {
    const a = makePlayer({}, 30, 40);
    const b = makePlayer({}, 30.5, 40);
    resolveCollisions([a, b]);
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeCloseTo(a.radius + b.radius, 5);
  });
});

describe('loose ball', () => {
  it('rolls to a stop under friction', () => {
    const b = createBall();
    b.vel = { x: 10, y: 0 };
    for (let i = 0; i < 60 * 3; i++) stepLooseBall(b, DT);
    expect(len(b.vel)).toBe(0);
    expect(b.pos.x).toBeGreaterThan(5);
  });

  it('falls and settles on the turf', () => {
    const b = createBall();
    b.z = 3;
    for (let i = 0; i < 60 * 4; i++) stepLooseBall(b, DT);
    expect(b.z).toBe(0);
    expect(b.vz).toBe(0);
  });
});
