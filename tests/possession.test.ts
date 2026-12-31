import { describe, expect, it } from 'vitest';
import { CLOCK, CPU_ATTACK, TEAMMATE } from '../src/data/balance';
import { Rng } from '../src/core/rng';
import { add, dist, limit, sub } from '../src/core/vec';
import { aroundCrease, pushOutOfCrease } from '../src/match/field';
import { Match, rollCpuOutcome } from '../src/match/match';
import { pullTo } from './helpers';

const DT = 1 / 60;

function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}

function shoot(m: Match, u: number, h: number): void {
  m.carrier!.pos = { x: 30, y: 24 };
  m.beginShotAim();
  m.setShotAim(u, h);
  run(m, 0.4);
  m.releaseShot();
  run(m, 2, () => m.ball.state !== 'SHOT');
}

/** Plays shots over fresh matches until one ends the wanted way. */
function matchAfter(kind: string, u: number, h: number): Match {
  for (let seed = 1; seed < 200; seed++) {
    const m = new Match(seed);
    shoot(m, u, h);
    if (m.lastResult === kind) return m;
  }
  throw new Error(`never got ${kind}`);
}

describe('3v3', () => {
  it('has three runners a side, each marked by one defender', () => {
    const m = new Match(1);
    expect(m.homeAttackers()).toHaveLength(3);
    expect(m.defenders()).toHaveLength(3);
    expect(new Set(m.defenders().map((d) => d.marksId)).size).toBe(3);
  });

  it('a pass goes to whichever teammate it is thrown at', () => {
    for (const id of ['A2', 'A3']) {
      const m = new Match(1);
      expect(m.beginPassAim()).toBe(true);
      m.setPassPull(pullTo(m.carrier!.pos, m.player(id)!.pos));
      expect(m.passPreview()?.receiver.id).toBe(id);
      m.releasePass();
      expect(m.ball.pass?.receiverId).toBe(id);
    }
  });

  it('teammates spread out, never bunch up for long, and only one cuts at a time', () => {
    let close = 0;
    let n = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = new Match(seed);
      let streak = 0;
      run(m, 18, () => {
        const [a, b] = m.teammatesOf(m.carrier!);
        expect(a.cutting && b.cutting).toBe(false);
        n++;
        const bunched = dist(a.pos, b.pos) < TEAMMATE.SPACING;
        if (bunched) close++;
        streak = bunched ? streak + DT : 0;
        expect(streak).toBeLessThan(2.5);
        return false;
      });
    }
    expect(close / n).toBeLessThan(0.1);
  });

  it('runners go around the crease to get behind the goal', () => {
    let p = { x: 30, y: 20 };
    const to = { x: 30, y: 9 };
    for (let i = 0; i < 300; i++) {
      const d = sub(aroundCrease(p, to, 0.9), p);
      p = pushOutOfCrease(add(p, limit(d, 0.12)), 0.9);
    }
    expect(dist(p, to)).toBeLessThan(0.5);
  });
});

describe('possession', () => {
  it.each([
    ['GOAL', 0.8, 0.8],
    ['SAVE', 0.1, 0.5],
  ])('after a %s, Team B attacks and then you get the ball back', (kind, u, h) => {
    const m = matchAfter(kind, u, h);
    expect(m.possession).toBe('AWAY');
    run(m, 3, () => m.state === 'CPU');
    expect(m.state).toBe('CPU');
    expect(m.canPass()).toBe(false);
    const before = m.score.AWAY;
    run(m, CPU_ATTACK.MAX_TIME + 0.1, () => m.state === 'CPU_RESULT');
    expect(m.state).toBe('CPU_RESULT');
    expect(m.score.AWAY - before).toBe(m.cpu!.outcome === 'GOAL' ? 1 : 0);
    run(m, 3, () => m.state === 'LIVE');
    expect(m.carrier?.id).toBe(m.controlledId);
    expect(m.possession).toBe('HOME');
    expect(m.shotClock).toBe(CLOCK.SHOT_CLOCK);
  });

  it('a wide shot goes to the team with the closest runner', () => {
    const next = new Set<string>();
    for (let seed = 1; seed < 150; seed++) {
      const m = new Match(seed);
      shoot(m, 1.2, 0.9);
      if (m.lastResult !== 'WIDE') continue;
      next.add(m.possession);
      const team = m.possession;
      run(m, 2, () => m.state !== 'RESULT');
      expect(m.state).toBe(team === 'HOME' ? 'LIVE' : 'CPU');
    }
    expect(next.size).toBeGreaterThan(0);
  });

  it('Team B uses up a sensible chunk of game clock', () => {
    const m = matchAfter('GOAL', 0.8, 0.8);
    run(m, 3, () => m.state === 'CPU');
    const before = m.clock;
    run(m, 6, () => m.state === 'CPU_RESULT');
    expect(before - m.clock).toBeGreaterThanOrEqual(CPU_ATTACK.MIN_CLOCK - 1);
    expect(before - m.clock).toBeLessThanOrEqual(CPU_ATTACK.MAX_CLOCK + 1);
  });

  it('Team B scores about as often as the balance file says', () => {
    const rng = new Rng(5);
    let goals = 0;
    for (let i = 0; i < 4000; i++) if (rollCpuOutcome(rng) === 'GOAL') goals++;
    expect(goals / 4000).toBeCloseTo(CPU_ATTACK.GOAL_CHANCE, 1);
  });
});

describe('shot clock', () => {
  it('does not cut off a shot in the air', () => {
    const m = new Match(1);
    m.carrier!.pos = { x: 30, y: 24 };
    m.beginShotAim();
    m.releaseShot();
    m.shotClock = 0.001;
    run(m, 0.1);
    expect(m.lastResult).not.toBe('SHOT CLOCK');
  });

  it('running out during a pass kills the ball for good', () => {
    const m = new Match(1);
    m.beginPassAim();
    m.setPassPull(pullTo(m.carrier!.pos, m.player('A2')!.pos));
    m.releasePass();
    m.shotClock = 0.05;
    run(m, 0.2);
    expect(m.lastResult).toBe('SHOT CLOCK');
    expect(m.ball.state).toBe('DEAD');
    run(m, 1);
    expect(m.ball.state).toBe('DEAD');
  });

  it('survives a whole idle game', () => {
    const m = new Match(7);
    run(m, 400);
    expect(m.quarter).toBe(CLOCK.QUARTERS);
    expect(m.score.AWAY).toBeGreaterThan(0);
  });
});
