import { HUD } from '../data/balance';
import { Camera } from '../core/camera';
import type { Input } from '../core/input';
import type { Renderer } from '../core/renderer';
import type { Scene } from '../core/scene';
import { drawHud } from '../ui/hud';
import { Controls } from './controls';
import { inShootingRange } from './field';
import { Match } from './match';
import { drawMatch } from './render';

const TOUCH_HINTS = ['LEFT SIDE: DRAG TO MOVE', 'RIGHT SIDE: SLIDE BACK TO PASS', 'TAP RIGHT SIDE: DODGE A POKE', 'IN RANGE: HOLD STILL TO SHOOT'];
const MOUSE_HINTS = ['WASD / ARROWS: MOVE', 'CLICK, DRAG BACK: PASS', 'CLICK OR E: DODGE A POKE', 'IN RANGE, HOLD CLICK OR SPACE: SHOOT'];

/** One game after another, from the opening faceoff to the final screen. */
export class MatchScene implements Scene {
  /** Seeded by the time, so no two games go the same. */
  readonly match = new Match(Date.now() >>> 0);
  private controls = new Controls();
  private camera = new Camera();
  private paused = false;
  private debug = false;
  private time = 0;
  private hintTime = HUD.HINT_DURATION;

  constructor(
    private r: Renderer,
    private input: Input,
  ) {
    this.match.newGame();
    this.camera.follow(this.match.ball.pos, 0, true);
  }

  update(dt: number): void {
    const a = this.controls.update(this.input, this.match, this.paused);
    if (a.toggleDebug) this.debug = !this.debug;
    if (a.togglePause) {
      this.paused = !this.paused;
      this.match.cancelAim();
      this.controls.reset();
    }
    if (a.reset) {
      this.match.newGame();
      this.controls.reset();
      this.paused = false;
    }
    if (this.paused) return;

    this.time += dt;
    // Hints fade faster once the player has started playing.
    if (this.hintTime > 0 && this.match.state === 'LIVE') this.hintTime -= this.controls.interacted ? dt * 2 : dt;

    this.match.step(dt * this.match.timeScale(), dt);
    this.camera.follow(this.match.ball.pos, dt);
  }

  render(fps: number): void {
    drawMatch(this.r, this.match, this.camera, this.time);
    const touch = this.input.lastKind !== 'mouse';
    const c = this.match.carrier;
    const showRange = this.match.canShoot() || (this.controls.undecided && !!c && inShootingRange(c.pos));
    drawHud(this.r, this.match, {
      fps,
      time: this.time,
      debug: this.debug,
      paused: this.paused,
      joystick: this.controls.move ? { origin: this.controls.move.origin, cur: this.controls.move.cur } : null,
      passSlide: this.controls.pass,
      hints: this.hintTime > 0 ? (touch ? TOUCH_HINTS : MOUSE_HINTS) : null,
      touch,
      shootPrompt: showRange ? 'HOLD TO SHOOT' : null,
    });
  }
}
