import { describe, expect, it } from 'vitest';
import { CLOCK, FACEOFF } from '../src/data/balance';
import { Rng } from '../src/core/rng';
import { cpuReaction } from '../src/match/faceoff';
import { Match } from '../src/match/match';
import { NEWCOMER, playGame, REGULAR } from './bots';

const DT = 1 / 60;
function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}
function game(seed = 1): Match {
  const m = new Match(seed);
  m.newGame();
  return m;
}
const until = (m: Match, phase: string) => run(m, 5, () => m.faceoff?.phase === phase);

/** Scores for you with a point-blank corner shot nobody can stop. */
function score(m: Match): void {
  m.players = m.players.filter((p) => p.role !== 'DEF');
  const before = m.score.HOME;
  for (let i = 0; i < 40 && m.score.HOME === before; i++) {
    m.resetPlay();
    m.players = m.players.filter((p) => p.role !== 'DEF');
    m.carrier!.pos = { x: 30, y: 21 };
    m.beginShotAim();
    m.setShotAim(-0.85, 0.85);
    m.releaseShot();
    run(m, 2, () => m.state !== 'LIVE' || m.ball.state !== 'SHOT');
  }
  expect(m.score.HOME).toBe(before + 1);
}

/** A faceoff tapped too early that Team B then scooped up. */
function lost(from = 1): Match {
  for (let seed = from; ; seed++) {
    const scout = game(seed);
    until(scout, 'SET');
    scout.tapThrough();
    run(scout, 6, () => scout.state === 'CPU' || !!scout.carrier);
    if (scout.state !== 'CPU') continue;
    const m = game(seed);
    until(m, 'SET');
    m.tapThrough();
    return m;
  }
}

describe('faceoffs', () => {
  it('start the game, and a fast tap wins the ball', () => {
    const m = game(2);
    expect(m.state).toBe('FACEOFF');
    until(m, 'GO');
    run(m, 0.1);
    m.tapThrough();
    expect(m.faceoff!.result).toBe('WON');
    run(m, 6, () => !!m.carrier);
    expect(m.carrier?.team).toBe('HOME');
    expect(m.carrier!.pos.y).toBeGreaterThan(40); // right where it was scooped
    expect(m.stats.faceoffsWon).toBe(1);
  });

  it('too early or no tap sends the ball toward Team B, who pick it up', () => {
    const early = lost();
    expect(early.faceoff!.result).toBe('EARLY');
    run(early, 6, () => early.state === 'CPU');
    expect(early.state).toBe('CPU');

    const slow = game();
    until(slow, 'DONE');
    expect(slow.faceoff!.result).toBe('LOST');
    slow.tapThrough(); // just missed it: too late to matter
    run(slow, 1, () => slow.ball.state === 'LOOSE');
    expect(slow.ball.vel.y).toBeLessThan(0);
  });

  it('taps left over from before never count', () => {
    const m = game();
    for (let i = 0; i < 10; i++) {
      m.tapThrough();
      run(m, 0.05);
    }
    expect(m.faceoff!.phase).toBe('READY');
  });

  it('a 0.3 s reaction wins about 60%, and ratings help', () => {
    const rng = new Rng(4);
    let wins = 0;
    for (let i = 0; i < 4000; i++) if (cpuReaction(rng, 2, 3) > 0.3) wins++;
    expect(wins / 4000).toBeGreaterThan(0.52);
    expect(wins / 4000).toBeLessThan(0.68);
    expect(cpuReaction(new Rng(1), 1, 9)).toBeGreaterThan(cpuReaction(new Rng(1), 9, 1));
    expect(cpuReaction(new Rng(1), 10, 1)).toBeGreaterThan(0.1); // always beatable
  });

  it('come after goals by either team', () => {
    const m = new Match(1);
    score(m);
    run(m, 3, () => m.state !== 'RESULT');
    expect(m.state).toBe('FACEOFF');

    for (let seed = 1; ; seed++) {
      const b = lost(seed);
      run(b, 6, () => b.state === 'CPU');
      if (b.cpu!.outcome !== 'GOAL') continue;
      run(b, 10, () => b.state !== 'CPU' && b.state !== 'CPU_RESULT');
      expect(b.score.AWAY).toBe(1);
      expect(b.state).toBe('FACEOFF');
      break;
    }
  });
});

describe('the end of a quarter', () => {
  it('stops live play, breaks, then faces off in the next one', () => {
    const m = new Match(1);
    m.clock = 0.01;
    m.step(DT, DT);
    expect(m.state).toBe('BREAK');
    m.tapThrough(); // a leftover tap doesn't skip it
    m.step(DT, DT);
    expect(m.state).toBe('BREAK');
    run(m, CLOCK.BREAK_TIME + 0.1, () => m.state !== 'BREAK');
    expect(m.state).toBe('FACEOFF');
    expect(m.quarter).toBe(2);
    expect(m.clock).toBe(CLOCK.QUARTER_SECONDS);
    expect(m.scoreByQuarter).toHaveLength(2);
  });

  it('a shot already in the air still counts', () => {
    let counted = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = new Match(seed);
      m.players = m.players.filter((p) => p.role !== 'DEF');
      m.carrier!.pos = { x: 30, y: 24 };
      m.beginShotAim();
      m.setShotAim(-0.8, 0.8);
      m.clock = 0.01;
      m.releaseShot();
      run(m, 5, () => m.state === 'BREAK');
      expect(m.state).toBe('BREAK');
      counted += m.score.HOME;
    }
    expect(counted).toBeGreaterThan(0);
  });

  it('lets a Team B attack finish first', () => {
    const m = lost();
    run(m, 6, () => m.state === 'CPU');
    m.clock = 1;
    m.tapThrough();
    expect(m.clock).toBe(0);
    expect(m.state).toBe('CPU');
    run(m, 10, () => m.state !== 'CPU' && m.state !== 'CPU_RESULT');
    expect(m.state).toBe('BREAK');
  });
});

describe('the end of the game', () => {
  it('ends at 0:00 of Q4 with a winner, and a tap starts a fresh one', () => {
    const m = new Match(1);
    score(m);
    m.resetPlay();
    m.quarter = CLOCK.QUARTERS;
    m.clock = 0.01;
    m.step(DT, DT);
    expect(m.state).toBe('FINAL');
    m.tapThrough(); // too soon
    expect(m.state).toBe('FINAL');
    run(m, CLOCK.FINAL_TAP_GUARD + 0.1);
    m.tapThrough();
    expect(m.state).toBe('FACEOFF');
    expect(m.score).toEqual({ HOME: 0, AWAY: 0 });
    expect(m.scoreByQuarter).toEqual([{ HOME: 0, AWAY: 0 }]);
    expect(m.stats.shots).toBe(0);
    expect(m.quarter).toBe(1);
  });

  it('a tie goes to overtime with no clock, and the first goal ends it', () => {
    const m = new Match(1);
    m.quarter = CLOCK.QUARTERS;
    m.clock = 0.01;
    m.step(DT, DT);
    expect(m.state).toBe('BREAK');
    run(m, CLOCK.BREAK_TIME + 0.1, () => m.state === 'FACEOFF');
    expect(m.overtime).toBe(true);
    m.resetPlay();
    run(m, 1);
    expect(m.clock).toBe(CLOCK.QUARTER_SECONDS);
    score(m);
    run(m, 3, () => m.state !== 'RESULT');
    expect(m.state).toBe('FINAL');
  });

  it('whole games always finish, in about 5 minutes, with the quarters adding up', () => {
    let minutes = 0;
    const n = 10;
    for (let seed = 1; seed <= n; seed++) {
      for (const k of [NEWCOMER, REGULAR]) {
        const g = playGame(seed, k);
        minutes += g.minutes / (n * 2);
        expect(g.m.state).toBe('FINAL');
        expect(g.m.score.HOME).not.toBe(g.m.score.AWAY);
        for (const team of ['HOME', 'AWAY'] as const) {
          expect(g.m.scoreByQuarter.reduce((sum, q) => sum + q[team], 0)).toBe(g.m.score[team]);
        }
      }
    }
    expect(minutes).toBeGreaterThan(4);
    expect(minutes).toBeLessThan(6);
  }, 30000);

  it('waits a different time for GO every faceoff', () => {
    const waits = [1, 2, 3, 4].map((s) => game(s).faceoff!.wait);
    expect(new Set(waits).size).toBe(4);
    for (const w of waits) expect(w).toBeGreaterThanOrEqual(FACEOFF.SET_MIN);
  });
});
