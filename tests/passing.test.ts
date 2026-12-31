import { describe, expect, it } from 'vitest';
import { PASS } from '../src/data/balance';
import {
  catchChance,
  interceptChance,
  passAimPoint,
  passPull01,
  passSpeed,
  solvePassTrajectory,
  trajectoryApex,
  trajectoryPoint,
} from '../src/match/passing';

const FROM = { x: 30, y: 40 };
const TO = { x: 45, y: 40 };

describe('pass aim', () => {
  it('pulling back leads the receiver the opposite way, capped', () => {
    const r = { x: 40, y: 30 };
    const a = passAimPoint(r, { x: 0, y: 10 }); // pull down → lead up (toward goal)
    expect(a.y).toBeLessThan(r.y);
    expect(a.x).toBeCloseTo(r.x);
    const far = passAimPoint(r, { x: 0, y: 1000 });
    expect(Math.hypot(far.x - r.x, far.y - r.y)).toBeCloseTo(PASS.MAX_LEAD_YD);
  });

  it('longer pulls throw faster', () => {
    expect(passPull01({ x: 0, y: 0 })).toBe(0);
    expect(passPull01({ x: 0, y: 999 })).toBe(1);
    expect(passSpeed(1, 7)).toBeGreaterThan(passSpeed(0, 7));
  });
});

describe('pass trajectory', () => {
  it('lands exactly at the aim point at catch height', () => {
    for (const speed of [PASS.LOB_SPEED, PASS.FLAT_SPEED]) {
      const tr = solvePassTrajectory(FROM, PASS.RELEASE_Z, TO, PASS.CATCH_Z, speed);
      const end = trajectoryPoint(FROM, PASS.RELEASE_Z, tr.vel, tr.vz, tr.time);
      expect(end.x).toBeCloseTo(TO.x, 6);
      expect(end.y).toBeCloseTo(TO.y, 6);
      expect(end.z).toBeCloseTo(PASS.CATCH_Z, 6);
    }
  });

  it('a lob arcs higher than a flat pass, high enough to clear a stick mid-flight', () => {
    const lob = solvePassTrajectory(FROM, PASS.RELEASE_Z, TO, PASS.CATCH_Z, PASS.LOB_SPEED);
    const flat = solvePassTrajectory(FROM, PASS.RELEASE_Z, TO, PASS.CATCH_Z, PASS.FLAT_SPEED);
    expect(trajectoryApex(PASS.RELEASE_Z, lob.vz)).toBeGreaterThan(trajectoryApex(PASS.RELEASE_Z, flat.vz));
    const lobMid = trajectoryPoint(FROM, PASS.RELEASE_Z, lob.vel, lob.vz, lob.time / 2);
    const flatMid = trajectoryPoint(FROM, PASS.RELEASE_Z, flat.vel, flat.vz, flat.time / 2);
    expect(lobMid.z).toBeGreaterThan(PASS.STICK_REACH_Z); // can't be intercepted mid-flight
    expect(flatMid.z).toBeLessThan(PASS.STICK_REACH_Z); // can
  });
});

describe('catch and interception', () => {
  it('catch chance falls with miss distance and with speed, rises with Stick Skill', () => {
    expect(catchChance(0, 10, 7)).toBeGreaterThan(catchChance(1, 10, 7));
    expect(catchChance(1, 10, 7)).toBeGreaterThan(catchChance(1.5, 10, 7));
    expect(catchChance(0.5, 22, 7)).toBeLessThan(catchChance(0.5, 12, 7));
    expect(catchChance(1, 10, 10)).toBeGreaterThan(catchChance(1, 10, 1));
  });

  it('catch chance stays in bounds', () => {
    expect(catchChance(0, 0, 10)).toBeLessThanOrEqual(PASS.CATCH_MAX);
    expect(catchChance(50, 50, 1)).toBeGreaterThanOrEqual(PASS.CATCH_MIN);
  });

  it('better defenders intercept more', () => {
    expect(interceptChance(10)).toBeGreaterThan(interceptChance(1));
    expect(interceptChance(1)).toBeCloseTo(PASS.INTERCEPT_AT_1);
  });
});
