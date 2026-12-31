import { CAMERA, DISPLAY, FIELD } from '../data/balance';
import { clamp, type Vec } from './vec';

/**
 * World (yards) ↔ canvas (px). The camera center follows the ball.
 *
 * The world is upright (you attack toward y = 0) but the screen is landscape, so the camera
 * turns it a quarter: the attacked goal is on the right, and world x runs down the screen.
 */
export class Camera {
  x = FIELD.WIDTH / 2;
  y = 50;

  follow(target: Vec, dt: number, snap = false): void {
    const tx = clamp(target.x, CAMERA.MIN_X, CAMERA.MAX_X);
    const ty = clamp(target.y - CAMERA.LOOK_AHEAD_YD, CAMERA.MIN_Y, CAMERA.MAX_Y);
    if (snap) {
      this.x = tx;
      this.y = ty;
      return;
    }
    const k = 1 - Math.exp(-CAMERA.FOLLOW_RATE * dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
  }

  /** z is height in yards; it lifts the point up the screen. */
  toScreen(p: Vec, z = 0): Vec {
    const ppy = DISPLAY.PIXELS_PER_YARD;
    return {
      x: Math.round((this.y - p.y) * ppy + DISPLAY.WIDTH / 2),
      y: Math.round((p.x - this.x) * ppy + CAMERA.CENTER_Y_PX - z * ppy * DISPLAY.Z_SCREEN_FACTOR),
    };
  }

  toWorld(s: Vec): Vec {
    const ppy = DISPLAY.PIXELS_PER_YARD;
    return { x: (s.y - CAMERA.CENTER_Y_PX) / ppy + this.x, y: this.y - (s.x - DISPLAY.WIDTH / 2) / ppy };
  }
}

/** A drag or stick direction on screen → the same direction on the field (length unchanged). */
export function screenDirToWorld(d: Vec): Vec {
  return { x: d.y, y: d.x === 0 ? 0 : -d.x };
}
