import { describe, expect, it } from 'vitest';
import type { Input, PointerEvt } from '../src/core/input';
import { mirror } from '../src/core/camera';
import { dist } from '../src/core/vec';
import { CLOCK, GOALIE_VIEW, INPUT, STOP } from '../src/data/balance';
import { landingRing, stickSaveChance } from '../src/match/ai/goalie';
import { faceDistance } from '../src/match/shooting';
import { faceToView } from '../src/ui/goalieView';
import { Controls } from '../src/match/controls';
import { Match } from '../src/match/match';
import { playGame, playStand, REGULAR, STOP_HITTER, STOP_IDLE, STOP_LEANER, STOP_NEW, STOP_REGULAR, STOP_SPAMMER, type Stopper } from './bots';

const DT = 1 / 60;
function run(m: Match, seconds: number, until?: () => boolean): void {
  for (let i = 0; i < seconds * 60; i++) {
    m.step(DT * m.timeScale(), DT);
    if (until?.()) return;
  }
}
function stand(seed = 1): Match {
  const m = new Match(seed);
  m.playDefense = true;
  m.startDefense();
  return m;
}
/** Your defender right in front of the ball carrier. */
function faceUp(m: Match): void {
  m.controlled!.pos = { x: m.carrier!.pos.x, y: m.carrier!.pos.y - 2.2 };
}
/** Team B shooting from in close with nobody around. */
function shotAtYou(seed = 1): Match {
  for (let s = seed; ; s++) {
    const m = stand(s);
    for (const d of m.defenders()) d.pos = { x: 5, y: 60 };
    m.carrier!.pos = { x: 30, y: 27 };
    run(m, 3, () => m.ball.shot?.hold === 0);
    if (m.saving && m.ball.shot!.outcome === 'ON_FRAME') return m;
  }
}

describe('playing defense', () => {
  it('puts you on whoever has the ball, and Team B on the attack', () => {
    const m = stand();
    expect(m.carrier?.team).toBe('AWAY');
    expect(m.controlled?.team).toBe('HOME');
    expect(m.controlled?.marksId).toBe(m.carrier?.id);
    expect(m.canPass()).toBe(false);
  });

  it('you switch to the receiver’s defender when they pass', () => {
    for (let s = 1; ; s++) {
      const m = stand(s);
      run(m, 14, () => m.ball.state === 'PASS' || !m.canDefend());
      if (m.ball.state !== 'PASS') continue;
      m.step(DT, DT);
      expect(m.controlled?.marksId).toBe(m.ball.pass?.receiverId);
      break;
    }
  });

  it('starts when Team B gets the ball, unless quick text is chosen', () => {
    for (const live of [true, false]) {
      const m = new Match(3);
      m.playDefense = live;
      const d = m.defenders()[0];
      m.carrier!.pos = { x: 50, y: 60 };
      m.ball.state = 'LOOSE';
      m.ball.pos = { ...d.pos };
      m.ball.z = 0;
      m.step(DT, DT);
      expect(m.canDefend()).toBe(live);
      if (!live) run(m, 3, () => m.state === 'CPU');
      expect(m.state).toBe(live ? 'LIVE' : 'CPU');
    }
  });

  it('a missed poke leaves you off balance and can’t be repeated right away', () => {
    const m = stand();
    m.controlled!.pos = { x: 5, y: 50 };
    expect(m.poke()).toBe(true);
    expect(m.stopping.recover).toBeGreaterThan(0);
    expect(m.poke()).toBe(false);
    expect(m.lunge({ x: 1, y: 0 })).toBe(false);
  });

  it('pokes land more often on a tell', () => {
    const rate = (tell: boolean): number => {
      let n = 0;
      for (let s = 1; s <= 300; s++) {
        const m = stand(s);
        faceUp(m);
        if (tell) m.attack!.tell = { time: 0.3, dir: { x: 1, y: 0 } };
        m.poke();
        if (m.ball.state === 'LOOSE') n++;
      }
      return n / 300;
    };
    const anytime = rate(false);
    expect(anytime).toBeGreaterThan(0.05);
    expect(rate(true)).toBeGreaterThan(anytime * 1.5);
  });

  it('bodying up slows them, but a roll beats it', () => {
    const gained = (body: boolean): number => {
      const m = stand();
      faceUp(m);
      m.attack!.patience = 9;
      const from = m.carrier!.pos.y;
      for (let i = 0; i < 40; i++) {
        m.setBody(body);
        m.step(DT, DT);
      }
      return from - m.carrier!.pos.y;
    };
    expect(gained(true)).toBeLessThan(gained(false));
    const m = stand();
    faceUp(m);
    m.setBody(true);
    m.attack!.tell = { time: 0.01, dir: { x: 1, y: 0 } };
    m.step(DT, DT);
    expect(m.controlled!.stun).toBeGreaterThan(0);
  });

  it('lunging into a dodge stops it', () => {
    const m = stand();
    faceUp(m);
    m.attack!.burst = { time: 0.4, dir: { x: 1, y: -0.3 } };
    m.lunge({ x: 1, y: 0 });
    m.step(DT, DT);
    expect(m.attack?.burst).toBeNull();
  });
});

describe('body checks', () => {
  /** Swipes straight at the carrier; `cue` = while they plant for a dodge. */
  const hit = (seed: number, cue: boolean, behind = false): Match => {
    const m = stand(seed);
    faceUp(m);
    m.carrier!.facing = { x: 0, y: behind ? 1 : -1 };
    m.attack!.patience = 9;
    if (cue) m.attack!.tell = { time: 0.3, dir: { x: 1, y: 0 } };
    expect(m.lunge({ x: 0.3, y: 1 })).toBe(true); // a sloppy swipe still counts
    expect(m.stopping.hit).toBe(true);
    m.step(DT, DT);
    return m;
  };
  const downed = (m: Match): boolean => m.attackers().some((p) => p.stun > 0);

  it('knock them down, often with the ball loose, best on a tell', () => {
    let any = 0;
    let cued = 0;
    let loose = 0;
    for (let s = 1; s <= 200; s++) {
      if (downed(hit(s, false))) any++;
      const m = hit(s, true);
      if (!downed(m)) continue;
      cued++;
      if (m.ball.state === 'LOOSE') loose++;
    }
    expect(any).toBeGreaterThan(20);
    expect(cued).toBeGreaterThan(any * 1.5);
    expect(loose / cued).toBeGreaterThan(0.4);
    expect(loose).toBeLessThan(cued);
  });

  it('a carrier who held on stays down, then gets going again', () => {
    for (let s = 1; ; s++) {
      const m = hit(s, true);
      if (!downed(m) || m.ball.state !== 'HELD') continue;
      run(m, 0.4);
      expect(dist(m.carrier!.vel, { x: 0, y: 0 })).toBeLessThan(0.1);
      run(m, 1.2);
      expect(m.carrier?.stun ?? 0).toBe(0);
      break;
    }
  });

  it('do nothing from behind, and a miss costs more than a missed poke', () => {
    for (let s = 1; s <= 40; s++) {
      const m = hit(s, true, true);
      expect(downed(m)).toBe(false);
      expect(m.stopping.recover).toBeGreaterThan(STOP.POKE_RECOVER);
    }
  });

  it('swiping anywhere else is still a lunge', () => {
    const m = stand();
    faceUp(m);
    m.lunge({ x: 1, y: 0 });
    expect(m.stopping.hit).toBe(false);
  });
});

describe('winning the ball', () => {
  it('a scoop turns the play around with everyone where they were on screen', () => {
    const m = stand();
    const me = m.controlled!;
    run(m, 0.5);
    const seen = mirror(me.pos);
    const theirs = m.attackers().map((p) => mirror(p.pos));
    m.ball.state = 'LOOSE';
    m.ball.ownerId = null;
    m.ball.pos = { ...me.pos };
    m.ball.z = 0;
    m.ball.vel = { x: 0, y: 0 };
    m.moveIntent = { x: 0, y: 1 };
    m.step(DT, DT);
    expect(m.flipped).toBe(false);
    expect(m.state).toBe('LIVE');
    expect(m.carrier?.id).toBe(m.controlledId);
    expect(dist(m.carrier!.pos, seen)).toBeLessThan(0.3);
    for (const p of m.defenders()) expect(Math.min(...theirs.map((t) => dist(t, p.pos)))).toBeLessThan(0.3);
    expect(m.moveIntent.y).toBe(-1); // the same thumb still pushes the same way on screen
    expect(m.stats.steals).toBe(1);
    expect(m.shotClock).toBeGreaterThan(CLOCK.SHOT_CLOCK);
  });

  it('after a stop your nearest player picks it up where it was left', () => {
    const m = stand();
    const left = mirror(m.carrier!.pos);
    m.shotClock = 0.01;
    m.step(DT, DT);
    expect(m.lastResult).toBe('SHOT CLOCK');
    expect(m.possession).toBe('HOME');
    run(m, 5, () => m.state === 'LIVE');
    expect(m.flipped).toBe(false);
    expect(dist(m.carrier!.pos, left)).toBeLessThan(4);
  });
});

describe('saves', () => {
  it('shots take the same real time to arrive', () => {
    const m = shotAtYou();
    expect(m.ball.shot!.elapsed).toBe(0); // you get all of it: the wind-up doesn't eat into it
    let t = 0;
    while (m.saving && t < 3) {
      m.step(DT * m.timeScale(), DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(STOP.SAVE_TIME - 0.1);
    expect(t).toBeLessThan(STOP.SAVE_TIME + 0.1);
  });

  it('getting the net there saves nearly all, the wrong side or nothing saves few', () => {
    const rate = (aim: 'there' | 'wrong side' | 'nothing'): number => {
      let saves = 0;
      const n = 60;
      for (let s = 1; s <= n; s++) {
        const m = shotAtYou(s * 50);
        const f = m.ball.shot!.final;
        run(m, 0.35);
        if (aim === 'there') m.moveStick(f);
        if (aim === 'wrong side') m.moveStick({ u: f.u > 0 ? -0.8 : 0.8, h: f.h });
        run(m, 2, () => !m.saving);
        if (m.lastResult === 'SAVE') saves++;
        else expect(m.score.AWAY).toBe(1);
      }
      return saves / n;
    };
    expect(rate('there')).toBeGreaterThan(0.85);
    expect(rate('wrong side')).toBeLessThan(0.2);
    expect(rate('nothing')).toBeLessThan(0.35);
  });

  it('the stick can change direction mid-shot, but too late is too late', () => {
    for (const [at, saved] of [[0.4, true], [STOP.SAVE_TIME - 0.05, false]] as const) {
      let saves = 0;
      for (let s = 1; s <= 30; s++) {
        const m = shotAtYou(s * 50);
        const f = m.ball.shot!.final;
        m.moveStick({ u: f.u > 0 ? -0.5 : 0.5, h: f.h });
        run(m, at);
        m.moveStick(f);
        run(m, 2, () => !m.saving);
        if (m.lastResult === 'SAVE') saves++;
      }
      if (saved) expect(saves).toBeGreaterThan(20);
      else expect(saves).toBeLessThan(12);
    }
  });

  it('the landing spot is always inside the ring, which closes in on it', () => {
    const final = { u: 0.7, h: 0.8 };
    let last = Infinity;
    for (let t = 0; t <= 1; t += 0.1) {
      const ring = landingRing(final, { x: -0.8, y: 0.6 }, t);
      expect(faceDistance(ring.at, final)).toBeLessThan(ring.radius);
      expect(ring.radius).toBeLessThan(last);
      last = ring.radius;
    }
    expect(faceDistance(landingRing(final, { x: -0.8, y: 0.6 }, 1).at, final)).toBeCloseTo(0);
  });

  it('the net on screen is the area that saves', () => {
    const net = { u: 0, h: 0.5 };
    expect(stickSaveChance(net, { u: STOP.NET_HALF_W * 0.95, h: 0.5 })).toBe(STOP.SAVE_IN_NET);
    expect(stickSaveChance(net, { u: 0, h: 0.5 + (STOP.NET_HALF_H / 2) * 0.95 })).toBe(STOP.SAVE_IN_NET);
    expect(stickSaveChance(net, { u: STOP.NET_HALF_W * STOP.SAVE_RIM * 1.01, h: 0.5 })).toBe(0);
  });
});

describe('touch on defense', () => {
  const setup = (m: Match) => {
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
    controls.update(input, m, false);
    return (type: PointerEvt['type'] | 'wait', x = 260, y = 120, start = { x: 260, y: 120 }, id = 1) => {
      if (type !== 'wait') queue.push({ type, track: { id, kind: 'touch', button: 0, start, pos: { x, y }, startTime: 0 } });
      controls.update(input, m, false);
    };
  };

  it('tap pokes, hold bodies up until you let go, swipe lunges the way it looks', () => {
    const m = stand();
    run(m, 0.5);
    m.controlled!.pos = { x: 5, y: 50 };
    const touch = setup(m);
    touch('down');
    touch('up');
    expect(m.controlled!.poke).not.toBeNull();

    const h = stand();
    run(h, 0.5);
    const hold = setup(h);
    hold('down');
    for (let i = 0; i < 15; i++) {
      h.step(DT, DT);
      hold('wait');
    }
    expect(h.stopping.body).toBe(true);
    hold('up');
    expect(h.stopping.body).toBe(false);
    expect(h.controlled!.poke).toBeNull();

    const s = stand();
    run(s, 0.5);
    const swipe = setup(s);
    swipe('down');
    swipe('move', 240); // left on screen = toward your own goal, which is small y here
    expect(s.stopping.lunge).toBeGreaterThan(0);
    expect(s.stopping.dir.y).toBeLessThan(-0.9);
  });

  it('on a shot, dragging anywhere moves the stick the same way on screen, and back', () => {
    const m = shotAtYou();
    const touch = setup(m);
    const screen = () => faceToView(m.stickTarget!);
    const start = screen();
    touch('down', 80, 120, { x: 80, y: 120 });
    expect(m.ball.shot!.stick).toBeNull(); // resting a thumb doesn't move it
    touch('move', 95, 105, { x: 80, y: 120 });
    expect(screen().x).toBeGreaterThan(start.x + 20);
    expect(screen().y).toBeLessThan(start.y - 20);
    touch('move', 200, 105, { x: 80, y: 120 }); // way past the post
    const post = screen().x;
    touch('move', 190, 105, { x: 80, y: 120 });
    expect(screen().x).toBeLessThan(post - 20); // turning back answers at once
  });

  it('a thumb already down takes over the stick without jumping', () => {
    const m = stand();
    run(m, 0.5);
    for (const d of m.defenders()) d.pos = { x: 5, y: 60 };
    m.carrier!.pos = { x: 30, y: 27 };
    const touch = setup(m);
    touch('down');
    touch('move', 265, 124);
    for (let i = 0; i < 200 && !m.saving; i++) {
      m.step(DT * m.timeScale(), DT);
      touch('wait');
    }
    expect(m.saving).toBe(true);
    const before = faceToView(m.stickTarget!).x;
    touch('move', 275, 124);
    expect(faceToView(m.stickTarget!).x - before).toBeCloseTo((10 / INPUT.SAVE_PX_PER_U) * GOALIE_VIEW.PX_PER_YD_X, 0);
  });
});

describe('a thumb that was already down', () => {
  it('moves the stick, whether it was lunging or steering, and a new press takes over', () => {
    const m = shotAtYou();
    const controls = new Controls();
    const queue: PointerEvt[] = [];
    const input = { drain: () => queue.splice(0), takePressed: () => new Set(), takeReleased: () => new Set(), keysDown: new Set(), hover: null, touchCount: () => 1 } as unknown as Input;
    controls.update(input, m, false);
    const move = (id: number, x: number) => {
      queue.push({ type: 'move', track: { id, kind: 'touch', button: 0, start: { x: 260, y: 120 }, pos: { x, y: 120 }, startTime: 0 } });
      controls.update(input, m, false);
    };
    controls.move = { id: 7, origin: { x: 60, y: 120 }, cur: { x: 60, y: 120 } };
    move(7, 62);
    move(7, 72);
    expect(m.ball.shot!.stick!.u).toBeCloseTo(-10 / INPUT.SAVE_PX_PER_U);
    expect(controls.saveThumb!.x).toBe(72);
    queue.push({ type: 'down', track: { id: 1, kind: 'touch', button: 0, start: { x: 260, y: 120 }, pos: { x: 260, y: 120 }, startTime: 0 } });
    controls.update(input, m, false);
    move(1, 250);
    expect(m.ball.shot!.stick!.u).toBeCloseTo(0);
    expect(controls.saveThumb!.x).toBe(250);
  });
});

describe('how hard it is', () => {
  const allowed = (k: Stopper): number => {
    const n = 200;
    let goals = 0;
    for (let s = 1; s <= n; s++) if (playStand(s + 1000, k).m.score.AWAY) goals++;
    return goals / n;
  };

  it('a regular player gives up about 3 in 10, a beginner 4 or 5, and neither spamming nor holding is a shortcut', () => {
    const regular = allowed(STOP_REGULAR);
    expect(regular).toBeGreaterThan(0.17);
    expect(regular).toBeLessThan(0.38);
    const beginner = allowed(STOP_NEW);
    expect(beginner).toBeGreaterThan(regular);
    expect(beginner).toBeLessThan(0.55);
    expect(allowed(STOP_SPAMMER)).toBeGreaterThan(regular + 0.05);
    expect(allowed(STOP_LEANER)).toBeGreaterThan(regular + 0.05);
    expect(allowed(STOP_HITTER)).toBeGreaterThan(regular + 0.05);
    expect(allowed(STOP_IDLE)).toBeGreaterThan(0.5);
  }, 30000);

  it('whole games with live defense finish in about 5 minutes', () => {
    let minutes = 0;
    for (let s = 1; s <= 8; s++) {
      const g = playGame(s, REGULAR, Infinity, STOP_REGULAR);
      expect(g.m.state).toBe('FINAL');
      minutes += g.minutes / 8;
    }
    expect(minutes).toBeGreaterThan(4);
    expect(minutes).toBeLessThan(6.2);
  }, 30000);
});
