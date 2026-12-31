import { describe, expect, it } from 'vitest';
import { INPUT } from '../src/data/balance';
import { faceToInset, INSET_PANEL } from '../src/ui/inset';
import { joystickVector, pickTeammate, routePointerDown, shotAim, type RouteContext } from '../src/match/controls';

const ctx: RouteContext = {
  canvasW: 320,
  teammates: [
    { id: 'A2', pos: { x: 80, y: 100 } },
    { id: 'A3', pos: { x: 60, y: 100 } },
  ],
  canPass: true,
  canShoot: true,
  pauseRect: INPUT.PAUSE_BUTTON,
  moving: false,
};

describe('touch routing', () => {
  it('touch on the teammate starts a pass, even in the joystick zone', () => {
    expect(routePointerDown({ x: 85, y: 105 }, 'touch', 0, ctx)).toBe('PASS');
  });
  it('passes to whichever teammate is closer to the touch', () => {
    expect(pickTeammate({ x: 76, y: 100 }, ctx)).toBe('A2');
    expect(pickTeammate({ x: 64, y: 100 }, ctx)).toBe('A3');
    expect(pickTeammate({ x: 84, y: 160 }, ctx)).toBeNull();
  });
  it('right side shoots only when in range', () => {
    expect(routePointerDown({ x: 260, y: 140 }, 'touch', 0, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 260, y: 140 }, 'touch', 0, { ...ctx, canShoot: false })).toBe('NONE');
  });
  it('left side is the joystick', () => {
    expect(routePointerDown({ x: 120, y: 160 }, 'touch', 0, ctx)).toBe('MOVE');
  });
  it('the pause button wins', () => {
    expect(routePointerDown({ x: 308, y: 6 }, 'touch', 0, ctx)).toBe('PAUSE');
  });
  it('no pass when you cannot pass', () => {
    expect(routePointerDown({ x: 80, y: 100 }, 'touch', 0, { ...ctx, canPass: false })).toBe('MOVE');
  });
});

describe('shooting at the goal view', () => {
  const left = faceToInset({ u: -0.7, h: 0.8 });

  it('touching either half of it shoots, but only in range', () => {
    expect(routePointerDown(left, 'touch', 0, ctx)).toBe('SHOT');
    expect(routePointerDown(left, 'touch', 0, { ...ctx, canShoot: false })).toBe('MOVE');
  });

  it('a teammate under it only takes direct touches', () => {
    const c = { ...ctx, teammates: [{ id: 'A2', pos: left }] };
    expect(routePointerDown(left, 'touch', 0, c)).toBe('PASS');
    expect(routePointerDown({ x: left.x + 12, y: left.y }, 'touch', 0, c)).toBe('SHOT');
  });

  it('aims under the finger and follows it across', () => {
    const right = faceToInset({ u: 0.6, h: 0.3 });
    expect(shotAim(left, left).u).toBeCloseTo(-0.7);
    expect(shotAim(left, left).h).toBeCloseTo(0.8);
    expect(shotAim(left, right).u).toBeCloseTo(0.6);
    expect(shotAim(left, right).h).toBeCloseTo(0.3);
  });

  it('a touch just off it still aims inside the posts on that side', () => {
    const p = { x: INSET_PANEL.x + INSET_PANEL.w + 8, y: 90 };
    expect(routePointerDown(p, 'touch', 0, ctx)).toBe('SHOT');
    const a = shotAim(p, p);
    expect(a.u).toBeGreaterThan(0.7);
    expect(a.u).toBeLessThan(1);
  });

  it('just off the left side, it moves unless the joystick is already held', () => {
    const p = { x: INSET_PANEL.x - 6, y: 90 };
    expect(routePointerDown(p, 'touch', 0, ctx)).toBe('MOVE');
    expect(routePointerDown(p, 'touch', 0, { ...ctx, moving: true })).toBe('SHOT');
  });

  it('a drag from farther away starts in the middle and moves with the finger', () => {
    const p = { x: 280, y: 140 };
    expect(shotAim(p, p).u).toBeCloseTo(0);
    expect(shotAim(p, { x: 262, y: 140 }).u).toBeLessThan(0);
    expect(shotAim(p, { x: 280, y: 125 }).h).toBeGreaterThan(0.5);
  });
});

describe('mouse routing', () => {
  it('left-drag from teammate passes; clicking the goal or right-drag shoots; other clicks do nothing', () => {
    expect(routePointerDown({ x: 80, y: 100 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 2, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 0, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 280, y: 100 }, 'mouse', 0, ctx)).toBe('NONE');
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
