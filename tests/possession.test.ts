import { describe, expect, it } from 'vitest';
import { CLOCK, CPU_ATTACK, DISPLAY, TEAMMATE } from '../src/data/balance';
import { textWidth } from '../src/ui/pixelFont';
import { Rng } from '../src/core/rng';
import { add, dist, limit, sub } from '../src/core/vec';
import { aroundCrease, pushOutOfCrease } from '../src/match/field';
import { cpuSteps, Match, rollCpuOutcome } from '../src/match/match';
import { Controls } from '../src/match/controls';
import type { Input, PointerEvt } from '../src/core/input';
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
    if (m.lastResult !== kind) continue;
    if (kind === 'GOAL') return m;
    run(m, 3, () => m.state === 'CPU');
    if (m.cpu?.outcome !== 'GOAL') return m;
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
        for (const d of m.defenders()) d.pokeCooldown = 9; // nobody takes the ball: this is about spacing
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
  it.each([['SAVE', 0.1, 0.5]])('after a %s, Team B attacks and then you get the ball back', (kind, u, h) => {
    const m = matchAfter(kind, u, h);
    expect(m.possession).toBe('AWAY');
    run(m, 3, () => m.state === 'CPU');
    expect(m.state).toBe('CPU');
    expect(m.canPass()).toBe(false);
    const before = m.score.AWAY;
    run(m, CPU_ATTACK.STEP_TIME * m.cpu!.steps.length + 0.1, () => m.state === 'CPU_RESULT');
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
    const m = matchAfter('SAVE', 0.1, 0.5);
    run(m, 3, () => m.state === 'CPU');
    const before = m.clock;
    run(m, 6, () => m.state === 'CPU_RESULT');
    expect(before - m.clock).toBeGreaterThanOrEqual(CPU_ATTACK.MIN_CLOCK - 1);
    expect(before - m.clock).toBeLessThanOrEqual(CPU_ATTACK.MAX_CLOCK + 1);
  });

  it('tapping goes one action at a time, then past the result to your ball', () => {
    const m = matchAfter('SAVE', 0.1, 0.5);
    run(m, 3, () => m.state === 'CPU');
    const { steps, outcome } = m.cpu!;
    const clock = m.clock;
    const score = m.score.AWAY;
    for (let i = 0; i < steps.length; i++) {
      expect(m.state).toBe('CPU');
      expect(m.cpu!.index).toBe(i);
      m.tapThrough();
    }
    expect(m.state).toBe('CPU_RESULT');
    expect(m.score.AWAY - score).toBe(outcome === 'GOAL' ? 1 : 0);
    expect(clock - m.clock).toBeGreaterThanOrEqual(CPU_ATTACK.MIN_CLOCK - 0.01); // skipping doesn't save game clock
    m.tapThrough();
    run(m, 0.05);
    expect(m.state).toBe('LIVE');
    m.tapThrough(); // extra taps do nothing on your ball
    expect(m.state).toBe('LIVE');
  });

  it('tapping through never throws a pass, and sliding passes work right after', () => {
    const m = matchAfter('SAVE', 0.1, 0.5);
    run(m, 3, () => m.state === 'CPU');
    const controls = new Controls();
    const queue: PointerEvt[] = [];
    const input = {
      drain: () => queue.splice(0),
      takePressed: () => new Set<string>(),
      takeReleased: () => new Set<string>(),
      keysDown: new Set<string>(),
      hover: null,
      touchCount: () => 1,
    } as unknown as Input;
    const touch = (type: PointerEvt['type'], x: number, start = 260) => {
      const track = { id: 1, kind: 'touch' as const, button: 0, start: { x: start, y: 150 }, pos: { x, y: 150 }, startTime: 0 };
      queue.push({ type, track });
      controls.update(input, m, false);
      run(m, 0.02);
    };
    // Spam taps that each slide a little, as thumbs do, into the first moments of having the ball.
    for (let i = 0; i < 12; i++) {
      touch('down', 260);
      touch('move', 235);
      touch('up', 235);
      if (m.state === 'LIVE') break;
    }
    expect(m.state).toBe('LIVE');
    touch('down', 260);
    touch('move', 235);
    touch('up', 235);
    expect(m.ball.state).toBe('HELD');
    run(m, CPU_ATTACK.TAP_GUARD);
    touch('down', 260);
    touch('move', 225);
    expect(m.aim?.kind).toBe('PASS');
    touch('up', 225);
    expect(m.ball.state).not.toBe('HELD');
  });

  it('every action fits on the screen and never gives away a goal', () => {
    const rng = new Rng(3);
    const last = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const steps = cpuSteps(rng, i % 2 ? 'GOAL' : 'SAVE');
      for (const s of steps) expect(textWidth(s, 2)).toBeLessThan(DISPLAY.WIDTH - 8);
      expect(new Set(steps).size).toBe(steps.length);
      last.add(steps[steps.length - 1]);
    }
    expect(last.size).toBeLessThanOrEqual(3); // goals and saves share the same shot lines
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

  it('a whole idle game ends in a loss', () => {
    const m = new Match(7);
    m.newGame();
    run(m, 900, () => m.state === 'FINAL');
    expect(m.state).toBe('FINAL');
    expect(m.score.AWAY).toBeGreaterThan(m.score.HOME);
  });
});
