/** The ball changes hands without anyone jumping to a new spot. */
import { describe, expect, it } from 'vitest';
import { FLOW, PASS, STOP } from '../src/data/balance';
import { mirror } from '../src/core/camera';
import type { Input, PointerEvt } from '../src/core/input';
import { Rng } from '../src/core/rng';
import { dist, scale, sub, type Vec } from '../src/core/vec';
import { Controls } from '../src/match/controls';
import { Match } from '../src/match/match';
import { createBot, createStopper, REGULAR, STOP_REGULAR } from './bots';

const DT = 1 / 60;
function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}

/** Your goalie has just saved one and has the ball. */
function saved(seed = 1): Match {
  for (let s = seed; ; s++) {
    const m = new Match(s);
    m.playDefense = true;
    m.startDefense();
    for (const d of m.defenders()) d.pos = { x: 5, y: 60 };
    m.carrier!.pos = { x: 30, y: 27 };
    run(m, 3, () => m.saving);
    if (m.ball.shot?.outcome !== 'ON_FRAME') continue;
    m.moveStick(m.ball.shot.final);
    run(m, 3, () => !m.saving);
    if (m.lastResult !== 'SAVE') continue;
    run(m, 3, () => m.throwingOut);
    return m;
  }
}

describe('changing ends', () => {
  it('nobody ever teleports in a whole game, except for faceoffs', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const m = new Match(seed);
      const rng = new Rng(seed);
      const attack = createBot(REGULAR, rng);
      const defend = createStopper(STOP_REGULAR, rng);
      m.playDefense = true;
      m.newGame();
      let before: { team: string; at: Vec }[] = [];
      let state: string = m.state;
      let sinceGo = 0;
      for (let f = 0; f < 60 * 60 * 15 && m.state !== 'FINAL'; f++) {
        if (m.canDefend()) defend(m);
        else if (m.state === 'LIVE') attack(m);
        sinceGo = m.faceoff?.phase === 'GO' ? sinceGo + DT : 0;
        if (sinceGo > 0.3) m.tapThrough();
        m.step(DT * m.timeScale(), DT);
        // On screen, where it counts: the view turns around along with the sides.
        const now = m.players.map((p) => ({ team: p.team, at: m.flipped ? mirror(p.pos) : p.pos }));
        if (m.state !== 'FACEOFF' && state !== 'FACEOFF') {
          for (const p of now) expect(Math.min(...before.filter((q) => q.team === p.team).map((q) => dist(q.at, p.at)))).toBeLessThan(1.5);
        }
        before = now;
        state = m.state;
      }
      expect(m.state).toBe('FINAL');
    }
  }, 30000);

  it('after a save your goalie has the ball, then throws it to somebody by themself', () => {
    let caught = 0;
    for (let s = 1; s <= 20; s++) {
      const m = saved(s * 20);
      expect(m.carrier?.team).toBe('HOME');
      expect(m.carrier!.pos.y).toBeGreaterThan(85); // at your own goal
      run(m, FLOW.OUTLET_TIME - 0.5);
      expect(m.throwingOut).toBe(true); // giving you time to choose
      run(m, 1, () => !m.throwingOut);
      expect(m.ball.state).toBe('PASS');
      run(m, 4, () => m.ball.state !== 'PASS');
      if (m.carrier?.team === 'HOME' && m.carrier.id === m.controlledId) caught++;
    }
    expect(caught).toBeGreaterThanOrEqual(14);
  });

  it('sliding back throws it like any other pass, and farther than a runner can', () => {
    for (const i of [0, 1, 2]) {
      const m = saved();
      const controls = new Controls();
      const queue: PointerEvt[] = [];
      const input = { drain: () => queue.splice(0), takePressed: () => new Set(), takeReleased: () => new Set(), keysDown: new Set(), hover: null, touchCount: () => 1 } as unknown as Input;
      run(m, 1.2);
      const mate = m.attackers()[i];
      const start = { x: 230, y: 100 };
      const touch = (type: PointerEvt['type'], pos: Vec) => {
        queue.push({ type, track: { id: 1, kind: 'touch', button: 0, start, pos, startTime: 0 } });
        controls.update(input, m, false);
      };
      touch('down', start);
      touch('up', start);
      expect(m.throwingOut).toBe(true); // a tap does nothing
      const pull = scale(sub(m.carrier!.pos, mate.pos), PASS.MAX_PULL_PX / FLOW.OUTLET_RANGE);
      const end = { x: start.x - pull.y, y: start.y + pull.x };
      touch('down', start);
      touch('move', end);
      expect(m.passPreview()?.receiver.id).toBe(mate.id);
      touch('up', end);
      expect(m.ball.pass?.receiverId).toBe(mate.id);
    }
    expect(FLOW.OUTLET_RANGE).toBeGreaterThan(PASS.MAX_THROW_YD);
  });

  it('their goalie throws it out too, and you defend from where you are', () => {
    for (let s = 1; ; s++) {
      const m = new Match(s);
      m.playDefense = true;
      m.carrier!.pos = { x: 30, y: 24 };
      m.beginShotAim();
      m.setShotAim(0.05, 0.5);
      m.releaseShot();
      run(m, 3, () => m.ball.state !== 'SHOT');
      if (m.lastResult !== 'SAVE') continue;
      run(m, 3, () => m.canDefend());
      expect(m.carrier?.role).toBe('KEEPER');
      expect(m.carrier?.team).toBe('AWAY');
      expect(m.poke() && m.ball.state !== 'HELD').toBe(false); // no checking a goalie
      run(m, 3, () => m.ball.state === 'PASS');
      expect(m.ball.state).toBe('PASS');
      break;
    }
  });

  it('a lost faceoff is still a race, and a won one usually yours', () => {
    const share = (win: boolean): number => {
      let ours = 0;
      for (let s = 1; s <= 60; s++) {
        const m = new Match(s);
        m.playDefense = true;
        m.newGame();
        run(m, 5, () => m.faceoff?.phase === 'GO');
        if (win) m.tapThrough();
        run(m, 8, () => !!m.carrier);
        if (m.carrier?.team === 'HOME') ours++;
      }
      return ours / 60;
    };
    expect(share(true)).toBeGreaterThan(0.7);
    expect(share(false)).toBeGreaterThan(0.1);
    expect(share(false)).toBeLessThan(0.5);
  });

  it('the view switches to the goal before the ball leaves their stick', () => {
    const m = new Match(1);
    m.playDefense = true;
    m.startDefense();
    for (const d of m.defenders()) d.pos = { x: 5, y: 60 };
    m.carrier!.pos = { x: 30, y: 27 };
    run(m, 3, () => m.saving);
    const from = { ...m.ball.pos };
    run(m, STOP.WATCH_TIME - 0.1);
    expect(m.saving).toBe(true);
    expect(dist(m.ball.pos, from)).toBe(0);
    run(m, 0.3);
    expect(dist(m.ball.pos, from)).toBeGreaterThan(0);
  });
});
