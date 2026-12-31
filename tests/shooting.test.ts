import { describe, expect, it } from 'vitest';
import { SHOT } from '../src/data/balance';
import { Rng } from '../src/core/rng';
import {
  applySpread,
  buildShotPath,
  classifyOutcome,
  classifyShotType,
  dragToAim,
  shotPathPoint,
  shotPower,
  shotSpeed,
  spreadRadius,
} from '../src/match/shooting';
import { inShootingRange } from '../src/match/field';

const base = { accuracy: 7, power: 0.8, speed01: 0, pressure: 0 };

describe('shooting range', () => {
  it('is inside 15 yd and in front of the goal line only', () => {
    expect(inShootingRange({ x: 30, y: 25 })).toBe(true);
    expect(inShootingRange({ x: 30, y: 40 })).toBe(false);
    expect(inShootingRange({ x: 30, y: 10 })).toBe(false); // behind the goal
  });
});

describe('aim and power', () => {
  it('drag: the reticle moves the same way as the finger and stays on the goal', () => {
    const a = dragToAim(20, -20);
    expect(a.u).toBeGreaterThan(0);
    expect(a.h).toBeGreaterThan(SHOT.AIM_DEFAULT_H);
    expect(dragToAim(0, 0)).toEqual({ u: 0, h: SHOT.AIM_DEFAULT_H });
    const far = dragToAim(-500, -500);
    expect(classifyOutcome(far)).toBe('ON_FRAME');
  });

  it('a quick tap is a usable shot, and holding adds power', () => {
    expect(shotPower(0)).toBeCloseTo(SHOT.TAP_POWER);
    expect(shotPower(0.3)).toBeGreaterThan(shotPower(0.1));
  });

  it('power fills over CHARGE_TIME and caps at MAX_CHARGE', () => {
    expect(shotPower(SHOT.CHARGE_TIME)).toBeCloseTo(1);
    expect(shotPower(99)).toBe(SHOT.MAX_CHARGE);
  });

  it('waits at 100% before overcharging', () => {
    const full = SHOT.CHARGE_TIME + SHOT.FULL_HOLD_TIME;
    expect(shotPower(full - 0.01)).toBeCloseTo(1);
    expect(shotPower(full + 0.1)).toBeGreaterThan(1);
    expect(shotPower(SHOT.MAX_AIM_REAL_TIME)).toBe(SHOT.MAX_CHARGE);
  });

  it('more power means a faster shot', () => {
    expect(shotSpeed(1, 7, 'OVERHAND')).toBeGreaterThan(shotSpeed(0.3, 7, 'OVERHAND'));
    expect(shotSpeed(1, 10, 'OVERHAND')).toBeGreaterThan(shotSpeed(1, 1, 'OVERHAND'));
  });
});

describe('accuracy spread', () => {
  it('shrinks with Accuracy', () => {
    expect(spreadRadius({ ...base, accuracy: 10 })).toBeLessThan(spreadRadius({ ...base, accuracy: 1 }));
  });
  it('grows with power, overcharge, movement and pressure', () => {
    const s = spreadRadius(base);
    expect(spreadRadius({ ...base, power: 1 })).toBeGreaterThan(s);
    expect(spreadRadius({ ...base, power: 1.4 })).toBeGreaterThan(spreadRadius({ ...base, power: 1 }));
    expect(spreadRadius({ ...base, speed01: 1 })).toBeGreaterThan(s);
    expect(spreadRadius({ ...base, pressure: 1 })).toBeGreaterThan(s);
  });
  it('scatter lands within the radius', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) {
      const f = applySpread({ u: 0, h: 0.5 }, 0.4, rng);
      expect(Math.hypot(f.u * 1, (f.h - 0.5) * 2)).toBeLessThanOrEqual(0.4 + 1e-9);
    }
  });
});

describe('shot type and outcome', () => {
  it('type comes from aim height', () => {
    expect(classifyShotType(0.1)).toBe('BOUNCE');
    expect(classifyShotType(0.4)).toBe('SIDEARM');
    expect(classifyShotType(0.9)).toBe('OVERHAND');
  });

  it('on frame, post or wide', () => {
    expect(classifyOutcome({ u: 0, h: 0.5 })).toBe('ON_FRAME');
    expect(classifyOutcome({ u: 0.99, h: 0.99 })).toBe('ON_FRAME');
    expect(classifyOutcome({ u: 1.05, h: 0.5 })).toBe('POST');
    expect(classifyOutcome({ u: 0, h: 1.03 })).toBe('POST');
    expect(classifyOutcome({ u: 1.5, h: 0.5 })).toBe('WIDE');
    expect(classifyOutcome({ u: 0, h: 1.4 })).toBe('WIDE');
  });
});

describe('shot path', () => {
  const start = { x: 36, y: 26, z: SHOT.RELEASE_Z };

  it('starts at the stick and ends on the goal face', () => {
    for (const type of ['OVERHAND', 'SIDEARM', 'BOUNCE'] as const) {
      const p = buildShotPath(start, { u: 0.5, h: 0.5 }, type, 25, 1);
      const a = shotPathPoint(p, 0);
      const e = shotPathPoint(p, 1);
      expect(a.x).toBeCloseTo(start.x);
      expect(a.z).toBeCloseTo(start.z);
      expect(e.x).toBeCloseTo(30.5);
      expect(e.y).toBeCloseTo(15);
      expect(e.z).toBeCloseTo(1);
    }
  });

  it('bounce shots touch the turf before the goal', () => {
    const p = buildShotPath(start, { u: 0, h: 0.1 }, 'BOUNCE', 25, 1);
    expect(shotPathPoint(p, p.split).z).toBeCloseTo(0);
  });
});
