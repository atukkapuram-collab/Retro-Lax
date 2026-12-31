import { describe, expect, it } from 'vitest';
import { CPU_ATTACK, INPUT, SHOT } from '../src/data/balance';
import type { Input, PointerEvt, PointerTrack } from '../src/core/input';
import { Match, type ShotAim } from '../src/match/match';
import { shotSpeed } from '../src/match/shooting';
import { faceToInset, INSET_PANEL } from '../src/ui/inset';
import { joystickVector, routePointerDown, Controls, type RouteContext } from '../src/match/controls';

const ctx: RouteContext = {
  canvasW: 320,
  canPass: true,
  canShoot: true,
  pauseRect: INPUT.PAUSE_BUTTON,
};

describe('touch routing', () => {
  it('anywhere on the right side passes, in shooting range or not', () => {
    expect(routePointerDown({ x: 260, y: 140 }, 'touch', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 260, y: 140 }, 'touch', 0, { ...ctx, canShoot: false })).toBe('PASS');
    expect(routePointerDown({ x: 180, y: 90 }, 'touch', 0, { ...ctx, canShoot: false })).toBe('PASS');
  });
  it('left side is the joystick', () => {
    expect(routePointerDown({ x: 120, y: 160 }, 'touch', 0, ctx)).toBe('MOVE');
  });
  it('the pause button wins', () => {
    expect(routePointerDown({ x: 308, y: 6 }, 'touch', 0, ctx)).toBe('PAUSE');
  });
  it('no pass when you cannot pass', () => {
    expect(routePointerDown({ x: 260, y: 140 }, 'touch', 0, { ...ctx, canPass: false, canShoot: false })).toBe('NONE');
  });
});

describe('shooting at the goal view', () => {
  const left = faceToInset({ u: -0.7, h: 0.8 });

  it('either half of it is a side press in range: tap, slide or hold', () => {
    expect(routePointerDown(left, 'touch', 0, ctx)).toBe('PASS');
    expect(routePointerDown(left, 'touch', 0, { ...ctx, canShoot: false })).toBe('MOVE');
  });

  it('a press just beside it is a side press, not a shot at the post', () => {
    expect(routePointerDown({ x: INSET_PANEL.x + INSET_PANEL.w + 4, y: 90 }, 'touch', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: INSET_PANEL.x - 4, y: 90 }, 'touch', 0, ctx)).toBe('MOVE');
  });
});

/** Drives the real controls and match with scripted touches. */
function rig(y = 26) {
  const m = new Match(1);
  m.players = m.players.filter((p) => p.role !== 'DEF'); // gestures only: nobody pokes or blocks
  m.carrier!.pos = { x: 30, y };
  const c = new Controls();
  let queue: PointerEvt[] = [];
  let track: PointerTrack | null = null;
  const input = {
    drain: () => queue.splice(0),
    takePressed: () => new Set<string>(),
    takeReleased: () => new Set<string>(),
    keysDown: new Set<string>(),
    hover: null,
    touchCount: () => 1,
  } as unknown as Input;
  const frame = () => {
    c.update(input, m, false);
    m.step(m.timeScale() / 60, 1 / 60);
  };
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) frame();
  };
  run(CPU_ATTACK.TAP_GUARD + 0.1);
  m.carrier!.pos = { x: 30, y };
  return {
    m,
    run,
    down(x: number, y: number) {
      track = { id: 1, kind: 'touch', button: 0, start: { x, y }, pos: { x, y }, startTime: 0 };
      queue.push({ type: 'down', track });
    },
    move(x: number, y: number) {
      track!.pos = { x, y };
      queue.push({ type: 'move', track: track! });
      frame();
    },
    up() {
      queue.push({ type: 'up', track: track! });
      frame();
    },
  };
}
const HOLD = INPUT.SHOT_HOLD_TIME + 0.05;

describe('press at the side: hold to shoot, slide to pass', () => {
  it('holding still in range becomes a shot that fires on release', () => {
    const g = rig();
    g.down(280, 140);
    g.run(HOLD);
    expect(g.m.aim).toMatchObject({ kind: 'SHOT', u: 0, h: SHOT.AIM_DEFAULT_H });
    g.move(282, 139); // still a shot once sliding to aim
    g.move(300, 125);
    const { u, h } = g.m.aim as ShotAim;
    expect(u).toBeCloseTo(20 / SHOT.AIM_PX_PER_U);
    expect(h).toBeCloseTo(SHOT.AIM_DEFAULT_H + 15 / SHOT.AIM_PX_PER_H);
    g.up();
    expect(g.m.ball.shot?.aim).toEqual({ u, h });
  });

  it('a small wobble while holding still shoots, aimed at the middle', () => {
    const g = rig();
    g.down(280, 140);
    g.move(283, 141);
    g.run(HOLD);
    expect(g.m.aim).toMatchObject({ kind: 'SHOT', u: 0 });
  });

  it('sliding first is a pass, even if the finger comes back and waits', () => {
    const g = rig();
    g.down(280, 140);
    g.move(265, 140);
    g.run(HOLD);
    expect(g.m.aim?.kind).toBe('PASS');
    g.move(280, 140);
    g.run(HOLD);
    expect(g.m.aim?.kind).toBe('PASS');
    g.up();
    expect(g.m.ball.state).toBe('HELD');
    g.down(280, 140);
    g.move(250, 140);
    g.up();
    expect(g.m.ball.state).toBe('PASS');
  });

  it('a quick tap dodges, on the goal view too, and never shoots or passes', () => {
    for (const [x, y] of [[280, 140], [200, 90]]) {
      const g = rig();
      g.down(x, y);
      g.run(0.1);
      g.up();
      expect(g.m.dodging.time).toBeGreaterThan(0);
      expect(g.m.ball.state).toBe('HELD');
      expect(g.m.aim).toBeNull();
    }
  });

  it('letting go after a longer hold out of range does nothing', () => {
    const g = rig(45);
    g.down(280, 140);
    g.run(HOLD);
    g.up();
    expect(g.m.dodging.time).toBe(0);
    expect(g.m.ball.state).toBe('HELD');
    expect(g.m.aim).toBeNull();
  });

  it('holding out of range never shoots', () => {
    const g = rig(45);
    g.down(280, 140);
    g.run(HOLD * 2);
    expect(g.m.aim?.kind).toBe('PASS');
    g.up();
    expect(g.m.ball.state).toBe('HELD');
  });

  it('turning back after sliding far past the post re-aims right away', () => {
    const g = rig();
    g.down(250, 140);
    g.run(HOLD);
    g.move(310, 60);
    expect(g.m.aim).toMatchObject({ u: SHOT.DRAG_MAX_U, h: SHOT.DRAG_MAX_H });
    g.move(295, 75);
    const a = g.m.aim as ShotAim;
    expect(a.u).toBeCloseTo(SHOT.DRAG_MAX_U - 15 / SHOT.AIM_PX_PER_U);
    expect(a.h).toBeCloseTo(SHOT.DRAG_MAX_H - 15 / SHOT.AIM_PX_PER_H);
  });

  it('holding on the goal view shoots at that spot, starting from tap power', () => {
    const g = rig();
    const p = faceToInset({ u: 0.6, h: 0.3 });
    g.down(p.x, p.y);
    g.run(INPUT.SHOT_HOLD_TIME);
    while (g.m.aim?.kind !== 'SHOT') g.run(1 / 60);
    g.up();
    const s = g.m.ball.shot!;
    expect(s.aim.u).toBeCloseTo(0.6);
    expect(s.aim.h).toBeCloseTo(0.3);
    expect(s.speed).toBeGreaterThanOrEqual(shotSpeed(SHOT.TAP_POWER, 7, s.type));
    expect(s.speed).toBeLessThan(shotSpeed(SHOT.TAP_POWER + 0.1, 7, s.type));
  });
});

describe('mouse routing', () => {
  it('left button passes, dodges or shoots; right-drag shoots', () => {
    expect(routePointerDown({ x: 80, y: 100 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 2, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 280, y: 100 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 280, y: 100 }, 'mouse', 0, { ...ctx, canPass: false, canShoot: false })).toBe('NONE');
  });
});

describe('joystick', () => {
  it('has a dead zone and saturates at the radius', () => {
    expect(joystickVector({ x: 0, y: 0 }, { x: 1, y: 0 })).toEqual({ x: 0, y: 0 });
    const full = joystickVector({ x: 0, y: 0 }, { x: 0, y: -100 });
    expect(Math.hypot(full.x, full.y)).toBeCloseTo(1);
    expect(full.y).toBeCloseTo(-1);
  });
});
