import { describe, expect, it } from 'vitest';
import { CLOCK } from '../src/data/balance';
import { Match } from '../src/match/match';
import { faceDistance } from '../src/match/shooting';
import { INSET_PANEL } from '../src/ui/inset';
import { SCOREBOARD_H, formatClock } from '../src/ui/scoreboard';

const DT = 1 / 60;

describe('scoreboard', () => {
  it('formats the clock', () => {
    expect(formatClock(720)).toBe('12:00');
    expect(formatClock(180)).toBe('3:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(0.2)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
  });

  it('does not overlap the goal close-up', () => {
    expect(SCOREBOARD_H).toBeLessThanOrEqual(INSET_PANEL.y);
  });
});

describe('game clock', () => {
  it('runs in live play and freezes during a result', () => {
    const m = new Match(1);
    for (let i = 0; i < 60; i++) m.step(DT, DT);
    expect(m.clock).toBeCloseTo(CLOCK.QUARTER_SECONDS - CLOCK.RATE);
    m.state = 'RESULT';
    m.resultTimer = 1;
    const before = m.clock;
    m.step(DT, DT);
    expect(m.clock).toBe(before);
  });

  it('moves to the next quarter, then stops at 0:00 in the last one', () => {
    const m = new Match(1);
    m.clock = 0.01;
    m.step(DT, DT);
    expect(m.quarter).toBe(2);
    expect(m.clock).toBe(CLOCK.QUARTER_SECONDS);
    m.quarter = CLOCK.QUARTERS;
    m.clock = 0.01;
    m.step(DT, DT);
    m.step(DT, DT);
    expect(m.quarter).toBe(CLOCK.QUARTERS);
    expect(m.clock).toBe(0);
  });
});

describe('score and possession', () => {
  it('counts goals for the home team, and a save gives the goalie possession', () => {
    let goals = 0;
    let saves = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const m = new Match(seed);
      m.carrier!.pos = { x: 30, y: 25 };
      m.beginShotAim();
      if (seed % 2) m.setShotAim(0.8, 0.8);
      else m.setShotAim(0.2, 0.5);
      for (let i = 0; i < 30; i++) m.step(DT, DT);
      m.releaseShot();
      for (let i = 0; i < 120 && m.ball.state === 'SHOT'; i++) m.step(DT, DT);
      expect(m.score.HOME).toBe(m.stats.goals);
      expect(m.score.AWAY).toBe(0);
      if (m.lastResult === 'SAVE') expect(m.possession).toBe('AWAY');
      if (m.state === 'RESULT') expect(m.shotResult?.kind).toBe(m.lastResult);
      if (m.shotResult?.kind === 'GOAL') expect(faceDistance(m.shotResult.goalieFace, m.shotResult.final)).toBeGreaterThan(0.49);
      goals += m.stats.goals;
      saves += m.stats.saves;
    }
    expect(goals).toBeGreaterThan(0);
    expect(saves).toBeGreaterThan(0);
  });
});
