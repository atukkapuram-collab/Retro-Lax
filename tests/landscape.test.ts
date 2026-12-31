import { describe, expect, it } from 'vitest';
import { DISPLAY } from '../src/data/balance';
import { Camera, screenDirToWorld } from '../src/core/camera';
import { boxToCanvas, fitScreen } from '../src/core/renderer';
import { GOAL_CENTER } from '../src/match/field';
import { Match } from '../src/match/match';
import { SCOREBOARD_H } from '../src/ui/scoreboard';

describe('landscape camera', () => {
  it('puts the attacked goal to the right of the ball at kickoff, on screen', () => {
    const m = new Match(1);
    const cam = new Camera();
    cam.follow(m.ball.pos, 0, true);
    const ball = cam.toScreen(m.ball.pos);
    const goal = cam.toScreen(GOAL_CENTER);
    expect(goal.x).toBeGreaterThan(ball.x);
    expect(goal.x).toBeLessThan(DISPLAY.WIDTH);
    expect(goal.y).toBeGreaterThan(SCOREBOARD_H);
    expect(goal.y).toBeLessThan(DISPLAY.HEIGHT);
  });

  it('screen directions match what the camera draws', () => {
    const cam = new Camera();
    const from = { x: 30, y: 40 };
    const a = cam.toScreen(from);
    for (const d of [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]) {
      const w = screenDirToWorld(d);
      const b = cam.toScreen({ x: from.x + w.x * 5, y: from.y + w.y * 5 });
      expect(Math.sign(b.x - a.x)).toBe(d.x);
      expect(Math.sign(b.y - a.y)).toBe(d.y);
    }
  });

  it('toWorld undoes toScreen', () => {
    const cam = new Camera();
    const w = cam.toWorld(cam.toScreen({ x: 22, y: 41 }));
    expect(w.x).toBeCloseTo(22);
    expect(w.y).toBeCloseTo(41);
  });
});

describe('landscape-only display', () => {
  it('fills a phone the same way whether it is upright or tilted', () => {
    const tilted = fitScreen(844, 390, 3, true);
    const upright = fitScreen(390, 844, 3, true);
    expect(tilted.rotated).toBe(false);
    expect(upright.rotated).toBe(true);
    expect([upright.width, upright.height]).toEqual([tilted.width, tilted.height]);
    expect(tilted.width).toBeGreaterThan(tilted.height);
  });

  it('never rotates on desktop', () => {
    expect(fitScreen(600, 900, 1, false).rotated).toBe(false);
  });

  it('maps touches back through the rotation', () => {
    // Turned clockwise, the canvas top-left corner is at the top right of the upright phone.
    expect(boxToCanvas(1, 0, true)).toEqual({ x: 0, y: 0 });
    expect(boxToCanvas(0, 1, true)).toEqual({ x: DISPLAY.WIDTH, y: DISPLAY.HEIGHT });
    expect(boxToCanvas(0.5, 0.5, false)).toEqual({ x: DISPLAY.WIDTH / 2, y: DISPLAY.HEIGHT / 2 });
  });
});
