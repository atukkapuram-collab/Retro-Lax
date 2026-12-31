import { CAMERA, DISPLAY, FIELD } from '../data/balance';
import { clamp, type Vec } from './vec';

/** World (yards) ↔ canvas (px). The camera center follows the ball. */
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
      x: Math.round((p.x - this.x) * ppy + DISPLAY.WIDTH / 2),
      y: Math.round((p.y - this.y) * ppy + DISPLAY.HEIGHT / 2 - z * ppy * DISPLAY.Z_SCREEN_FACTOR),
    };
  }

  toWorld(s: Vec): Vec {
    const ppy = DISPLAY.PIXELS_PER_YARD;
    return { x: (s.x - DISPLAY.WIDTH / 2) / ppy + this.x, y: (s.y - DISPLAY.HEIGHT / 2) / ppy + this.y };
  }
}
