import { describe, expect, it } from 'vitest';
import { INPUT } from '../src/data/balance';
import { joystickVector, routePointerDown, type RouteContext } from '../src/match/controls';

const ctx: RouteContext = {
  canvasW: 180,
  teammateScreen: { x: 40, y: 200 },
  canPass: true,
  canShoot: true,
  pauseRect: INPUT.PAUSE_BUTTON,
};

describe('touch routing', () => {
  it('touch on the teammate starts a pass, even in the joystick zone', () => {
    expect(routePointerDown({ x: 45, y: 205 }, 'touch', 0, ctx)).toBe('PASS');
  });
  it('right side shoots only when in range', () => {
    expect(routePointerDown({ x: 150, y: 250 }, 'touch', 0, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 150, y: 250 }, 'touch', 0, { ...ctx, canShoot: false })).toBe('NONE');
  });
  it('left side is the joystick', () => {
    expect(routePointerDown({ x: 60, y: 280 }, 'touch', 0, ctx)).toBe('MOVE');
  });
  it('the pause button wins', () => {
    expect(routePointerDown({ x: 168, y: 6 }, 'touch', 0, ctx)).toBe('PAUSE');
  });
  it('no pass when you cannot pass', () => {
    expect(routePointerDown({ x: 40, y: 200 }, 'touch', 0, { ...ctx, canPass: false })).toBe('MOVE');
  });
});

describe('mouse routing', () => {
  it('left-drag from teammate passes; right-drag shoots; other clicks do nothing', () => {
    expect(routePointerDown({ x: 40, y: 200 }, 'mouse', 0, ctx)).toBe('PASS');
    expect(routePointerDown({ x: 100, y: 100 }, 'mouse', 2, ctx)).toBe('SHOT');
    expect(routePointerDown({ x: 100, y: 100 }, 'mouse', 0, ctx)).toBe('NONE');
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
