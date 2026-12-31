import { describe, expect, it } from 'vitest';
import { INPUT } from '../src/data/balance';
import { joystickVector, routePointerDown, type RouteContext } from '../src/match/controls';

const ctx: RouteContext = {
  canvasW: 320,
  teammateScreen: { x: 80, y: 100 },
  canPass: true,
  canShoot: true,
  pauseRect: INPUT.PAUSE_BUTTON,
};

describe('touch routing', () => {
  it('touch on the teammate starts a pass, even in the joystick zone', () => {
    expect(routePointerDown({ x: 85, y: 105 }, 'touch', 0, ctx)).toBe('PASS');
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

describe('mouse routing', () => {
  it('left-drag from teammate passes; right-drag shoots; other clicks do nothing', () => {
    expect(routePointerDown({ x: 80, y: 100 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 2, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 200, y: 100 }, 'mouse', 0, ctx)).toBe('NONE');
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
