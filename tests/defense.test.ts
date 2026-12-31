import { describe, expect, it } from 'vitest';
import { CHECK, DEFENDER, DODGE } from '../src/data/balance';
import { dist, type Vec } from '../src/core/vec';
import { carelessRate, containTarget, cushion, inShotLane, pokeChance, type CarrierRead } from '../src/match/ai/checks';
import { distToGoal } from '../src/match/field';
import { Match } from '../src/match/match';
import { NEWCOMER, play, REGULAR, RUSHER, SPAMMER } from './bots';

const DT = 1 / 60;
function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}

/** You at `pos` with your defender `gap` yards goal-side; the others are far away. */
function duel(seed: number, pos: Vec = { x: 30, y: 38 }, gap = 2.2) {
  const m = new Match(seed);
  const c = m.carrier!;
  c.pos = { ...pos };
  const d = m.defenders().find((p) => p.marksId === c.id)!;
  d.pos = { x: pos.x, y: pos.y - gap };
  return { m, c, d };
}
const windup = (m: Match) => m.defenders().find((d) => d.poke?.phase === 'WINDUP');

describe('containing', () => {
  it('gives space up the field, less near the goal, and steps up on someone standing still', () => {
    expect(cushion({ x: 30, y: 45 }, 1)).toBeGreaterThan(cushion({ x: 30, y: 28 }, 1));
    expect(cushion({ x: 30, y: 45 }, 0)).toBe(DEFENDER.STEP_UP_DIST);
  });
  it('stays goal-side and takes away the inside', () => {
    for (const x of [18, 42]) {
      const man = { x, y: 35 };
      const t = containTarget(man, 3);
      const straight = containTarget({ x: 30, y: 35 }, 3);
      expect(straight.x).toBeCloseTo(30);
      expect(distToGoal(t)).toBeLessThan(distToGoal(man));
      const direct = x + ((30 - x) / Math.hypot(30 - x, 20)) * 3;
      expect(Math.abs(t.x - 30)).toBeLessThan(Math.abs(direct - 30));
    }
  });
});

describe('pokes', () => {
  const read = (o: Partial<CarrierRead> = {}): CarrierRead => ({ vel: { x: 6, y: 0 }, speed01: 1, toDefender: { x: 0, y: -2 }, shooting: false, ...o });
  const still = read({ vel: { x: 0, y: 0 }, speed01: 0 });
  const headOn = read({ vel: { x: 0, y: -6 } });

  it('punish standing still, running at them and shooting on top of them', () => {
    for (const r of [still, headOn, read({ shooting: true })]) expect(carelessRate(r)).toBeGreaterThan(carelessRate(read()));
    expect(pokeChance(still, 6, 7, false)).toBeGreaterThan(pokeChance(read(), 6, 7, false));
    expect(pokeChance(read(), 6, 7, true)).toBeGreaterThan(pokeChance(read(), 6, 7, false));
  });

  it('always come after a full visible wind-up', () => {
    let strips = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { m } = duel(seed);
      let warned = 0;
      run(m, 6, () => {
        if (windup(m)) warned += DT;
        return m.stats.strips > 0;
      });
      if (!m.stats.strips) continue;
      strips++;
      expect(warned).toBeGreaterThanOrEqual(CHECK.WINDUP - 2 * DT);
    }
    expect(strips).toBeGreaterThan(20); // standing around with the ball loses it
  });

  it('knock the ball loose near where it was, and both teams win some scrambles', () => {
    const won = { HOME: 0, AWAY: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      const { m, c } = duel(seed);
      run(m, 6, () => m.stats.strips > 0);
      if (!m.stats.strips) continue;
      expect(m.ball.state).toBe('LOOSE');
      expect(dist(m.ball.pos, c.pos)).toBeLessThan(2.5);
      run(m, 5, () => m.ball.state === 'HELD');
      if (m.carrier) won[m.carrier.team]++;
    }
    expect(won.HOME).toBeGreaterThan(5);
    expect(won.AWAY).toBeGreaterThan(5);
  });

  it('a pass during the wind-up beats it', () => {
    const { m } = duel(1);
    run(m, 6, () => !!windup(m));
    m.beginPassAim();
    m.setPassPull({ x: 20, y: 20 });
    m.releasePass();
    run(m, CHECK.WINDUP + 0.1);
    expect(m.stats.strips).toBe(0);
  });
});

describe('dodging', () => {
  it('timed to the poke: they stumble, time slows, and you get by', () => {
    const { m, c, d } = duel(1);
    run(m, 6, () => !!windup(m)); // right as the warning starts
    m.moveIntent = { x: 0.6, y: -0.8 };
    expect(m.dodge()).toBe(true);
    expect(d.stun).toBeCloseTo(DODGE.STUMBLE);
    expect(m.timeScale()).toBeLessThan(1);
    expect(m.stats.ankles).toBe(1);
    run(m, 1);
    expect(m.carrier).toBe(c);
    expect(distToGoal(c.pos)).toBeLessThan(distToGoal(d.pos));
  });

  it('with no poke coming: no stumble, a poke right after, and a cooldown', () => {
    const { m, d } = duel(1);
    m.moveIntent = { x: 1, y: 0 };
    expect(m.dodge()).toBe(true);
    expect(d.stun).toBe(0);
    expect(m.dodge()).toBe(false);
    m.moveIntent = { x: 0, y: 0 };
    run(m, DODGE.TIME + DODGE.EXPOSED_TIME, () => !!windup(m));
    expect(windup(m)).toBeDefined();
  });

  it('without a direction, it steps sideways', () => {
    const { m, c } = duel(1, { x: 36, y: 38 });
    m.dodge();
    expect(c.vel.x).toBeGreaterThan(5);
  });
});

describe('help and shots', () => {
  it('a slide comes about half a second after you beat your man, and leaves someone open', () => {
    const { m, c, d } = duel(1, { x: 30, y: 32 });
    d.stun = 1.5;
    run(m, DEFENDER.SLIDE_DELAY - 0.1);
    expect(d.marksId).toBe(c.id);
    run(m, 0.2);
    expect(m.stats.slides).toBe(1);
    expect(d.marksId).toBe(m.leftOpenId);
    expect(m.defenders().filter((p) => p.marksId === c.id)).toHaveLength(1);
    expect(new Set(m.defenders().map((p) => p.marksId)).size).toBe(3);
  });

  it('only someone between you and the goal can block', () => {
    const me = { x: 30, y: 26 };
    expect(inShotLane({ x: 30, y: 24 }, me)).toBe(true);
    expect(inShotLane({ x: 30, y: 28 }, me)).toBe(false);
    expect(inShotLane({ x: 32, y: 26 }, me)).toBe(false);
    expect(inShotLane({ x: 30, y: 21 }, me)).toBe(false);
  });

  it('shooting into them gets blocked a lot, over a stumbling one never', () => {
    const blocks = [0, 1].map((stun) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const { m, d } = duel(seed, { x: 30, y: 26 });
        d.stun = stun;
        m.beginShotAim();
        m.releaseShot();
        n += m.stats.blocks;
      }
      return n;
    });
    expect(blocks[0]).toBeGreaterThan(20);
    expect(blocks[1]).toBe(0);
  });
});

describe('difficulty', () => {
  it('a newcomer scores on roughly 3 of 10, careless play less, good reads much more', () => {
    const n = 200;
    const [rusher, spammer, newcomer, regular, dumper] = [RUSHER, SPAMMER, NEWCOMER, REGULAR, { ...REGULAR, passing: 0, dumps: 1 }].map((k) => play(k, n).goals);
    expect(rusher).toBeGreaterThan(0.12);
    expect(Math.max(rusher, spammer)).toBeLessThan(newcomer);
    expect(newcomer).toBeGreaterThan(0.28);
    expect(newcomer).toBeLessThan(0.5);
    expect(regular).toBeGreaterThan(newcomer + 0.1);
    expect(dumper).toBeGreaterThanOrEqual(regular);
  }, 30000);
});
