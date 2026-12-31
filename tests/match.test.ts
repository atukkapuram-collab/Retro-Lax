import { describe, expect, it } from 'vitest';
import { Match } from '../src/match/match';
import { pullTo } from './helpers';

const DT = 1 / 60;

function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}

describe('Match (headless)', () => {
  it('unguarded, holding the ball keeps it until the shot clock runs out', () => {
    const m = new Match(1);
    m.players = m.players.filter((p) => p.role !== 'DEF');
    run(m, 19);
    expect(m.state).toBe('LIVE');
    expect(m.carrier?.team).toBe('HOME');
    run(m, 1.5);
    expect(m.lastResult).toBe('SHOT CLOCK');
    expect(m.possession).toBe('AWAY');
  });

  it('a shot from range ends in a result or a rebound, and is counted', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = new Match(seed);
      m.players = m.players.filter((p) => p.role !== 'DEF');
      const c = m.carrier!;
      c.pos = { x: 30, y: 25 };
      expect(m.canShoot()).toBe(true);
      expect(m.beginShotAim()).toBe(true);
      m.setShotAim(0.7, 0.8);
      run(m, 0.6);
      m.releaseShot();
      run(m, 2, () => m.ball.state !== 'SHOT');
      expect(m.stats.shots).toBe(1);
      expect(m.stats.goals + m.stats.saves + m.stats.wide + m.stats.posts).toBe(1);
    }
  });

  it('cannot shoot from outside the arc', () => {
    const m = new Match(2);
    m.carrier!.pos = { x: 30, y: 45 };
    expect(m.beginShotAim()).toBe(false);
  });

  it('passes get caught or turn loose, and catching switches control', () => {
    let caught = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = new Match(seed);
      const passer = m.carrier!;
      expect(m.beginPassAim()).toBe(true);
      run(m, 0.2);
      m.setPassPull(pullTo(passer.pos, m.player(seed % 2 ? 'A2' : 'A3')!.pos));
      m.releasePass();
      expect(m.ball.state).toBe('PASS');
      run(m, 4, () => m.ball.state !== 'PASS');
      expect(m.stats.passes).toBe(1);
      if (m.carrier && m.carrier.team === 'HOME' && m.carrier.id !== passer.id) {
        caught++;
        expect(m.controlledId).toBe(m.carrier.id);
      }
    }
    expect(caught).toBeGreaterThan(10); // an easy lob to a teammate is usually caught
  });

  it('the pass aim window auto-releases after 2 real seconds', () => {
    const m = new Match(3);
    m.beginPassAim();
    m.setPassPull({ x: 0, y: 30 });
    run(m, 2.1, () => m.aim === null);
    expect(m.aim).toBeNull();
    expect(m.stats.passes).toBe(1);
  });

  it('letting go without sliding keeps the ball', () => {
    const m = new Match(3);
    m.beginPassAim();
    m.setPassPull({ x: 1, y: 2 });
    expect(m.passPreview()).toBeNull();
    m.releasePass();
    expect(m.aim).toBeNull();
    expect(m.ball.state).toBe('HELD');
    expect(m.stats.passes).toBe(0);
  });

  it('is deterministic for a seed', () => {
    const a = new Match(9);
    const b = new Match(9);
    run(a, 10);
    run(b, 10);
    expect(a.players.map((p) => p.pos)).toEqual(b.players.map((p) => p.pos));
  });
});
