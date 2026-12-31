import { describe, expect, it } from 'vitest';
import { GOALIE } from '../src/data/balance';
import { goalieHome, goalieReactionDelay, saveChance, stepFacePoint } from '../src/match/ai/goalie';

const face = { u: 0, h: GOALIE.READY_H };
const save = (u: number, h: number, type: 'OVERHAND' | 'SIDEARM' | 'BOUNCE' = 'OVERHAND', g = 7) =>
  saveChance({ face, shot: { u, h }, type, goaltending: g });

describe('save chance', () => {
  it('is higher at the body than in the corners', () => {
    expect(save(0, GOALIE.READY_H)).toBeGreaterThan(0.8);
    expect(save(0.95, 0.95)).toBeLessThan(save(0.3, 0.5));
    expect(save(0.95, 0.95)).toBe(0);
  });

  it('bounce shots are harder to save', () => {
    expect(save(0.2, 0.15, 'BOUNCE')).toBeLessThan(save(0.2, 0.15, 'SIDEARM'));
  });

  it('applies the stick-side bonus', () => {
    const stick = save(0.3 * GOALIE.STICK_SIDE, GOALIE.READY_H);
    const off = save(-0.3 * GOALIE.STICK_SIDE, GOALIE.READY_H);
    expect(stick - off).toBeCloseTo(GOALIE.STICK_SIDE_BONUS, 5);
  });

  it('better goalies save more and react sooner', () => {
    expect(save(0.2, 0.5, 'OVERHAND', 10)).toBeGreaterThan(save(0.2, 0.5, 'OVERHAND', 1));
    expect(goalieReactionDelay(10)).toBeLessThan(goalieReactionDelay(1));
  });

  it('never exceeds MAX_SAVE', () => {
    expect(save(0, GOALIE.READY_H, 'OVERHAND', 10)).toBeLessThanOrEqual(GOALIE.MAX_SAVE);
  });
});

describe('goalie movement', () => {
  it('face point moves toward the target at limited speed', () => {
    const next = stepFacePoint(face, { u: 1, h: 0.9 }, 1 / 60, 7);
    expect(next.u).toBeGreaterThan(0);
    expect(next.u).toBeLessThan(0.2);
    const done = stepFacePoint(face, { u: 0.01, h: GOALIE.READY_H }, 1, 7);
    expect(done.u).toBeCloseTo(0.01);
  });

  it('plays the arc toward the ball, clamped when the ball is behind the goal', () => {
    const front = goalieHome({ x: 30, y: 30 });
    expect(front.x).toBeCloseTo(30);
    expect(front.y).toBeCloseTo(15 + GOALIE.ARC_RADIUS);
    const behind = goalieHome({ x: 31, y: 5 });
    expect(behind.y).toBeGreaterThan(15); // never steps behind the goal line
  });
});
