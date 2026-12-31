/**
 * Turns raw pointer/keyboard input into match actions.
 *
 * Touch layout (landscape, attacking left to right):
 *   - touch starting on/near your teammate → pass (pull back like a slingshot, release)
 *   - right half of the screen, while in shooting range → shot (pull back to aim, hold for power)
 *   - left half → floating joystick
 * Mouse/keyboard: WASD/arrows move, left-drag from teammate passes, right-drag shoots,
 * or hold Space to charge and aim with the mouse over the goal close-up.
 */
import { DISPLAY, INPUT, PASS } from '../data/balance';
import { screenDirToWorld, type Camera } from '../core/camera';
import type { Input, PointerKind } from '../core/input';
import { dist, len, norm, scale, sub, vec, type Vec } from '../core/vec';
import { insetToFace } from '../ui/inset';
import type { Match } from './match';
import { slingshotToAim } from './shooting';

export type GestureKind = 'PASS' | 'SHOT' | 'MOVE' | 'PAUSE' | 'NONE';

export interface RouteContext {
  canvasW: number;
  teammateScreen: Vec | null;
  canPass: boolean;
  canShoot: boolean;
  pauseRect: { x: number; y: number; w: number; h: number };
}

function inRect(p: Vec, r: RouteContext['pauseRect']): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** Decide what a new pointer press means. Pure, so it is unit-tested. */
export function routePointerDown(p: Vec, kind: PointerKind, button: number, ctx: RouteContext): GestureKind {
  if (inRect(p, ctx.pauseRect)) return 'PAUSE';
  const nearMate = ctx.canPass && !!ctx.teammateScreen && dist(p, ctx.teammateScreen) <= PASS.PICK_RADIUS_PX;
  if (kind === 'mouse') {
    if (button === 2) return ctx.canShoot ? 'SHOT' : 'NONE';
    if (button === 0 && nearMate) return 'PASS';
    return 'NONE';
  }
  if (nearMate) return 'PASS';
  if (p.x >= ctx.canvasW * INPUT.SHOOT_ZONE_START) return ctx.canShoot ? 'SHOT' : 'NONE';
  return 'MOVE';
}

/** Joystick drag → move vector of length 0..1. */
export function joystickVector(origin: Vec, cur: Vec): Vec {
  const d = sub(cur, origin);
  const m = len(d) / INPUT.JOYSTICK_RADIUS_PX;
  if (m < INPUT.JOYSTICK_DEAD_ZONE) return vec();
  return scale(norm(d), Math.min(1, m));
}

export interface ControlActions {
  togglePause: boolean;
  toggleDebug: boolean;
  reset: boolean;
}

export class Controls {
  move: { id: number; origin: Vec; cur: Vec } | null = null;
  private passId: number | null = null;
  private passStart: Vec = vec();
  private shotId: number | null = null;
  private shotStart: Vec = vec();
  private spaceAiming = false;
  /** True once the player has done anything (hides hints sooner). */
  interacted = false;

  reset(): void {
    this.move = null;
    this.passId = null;
    this.shotId = null;
    this.spaceAiming = false;
  }

  update(input: Input, m: Match, cam: Camera, paused: boolean): ControlActions {
    const actions: ControlActions = { togglePause: false, toggleDebug: false, reset: false };

    // A gesture whose aim ended on its own (auto-release, play over) stops steering anything.
    if (!m.aim) {
      this.passId = null;
      this.shotId = null;
      this.spaceAiming = false;
    }

    for (const ev of input.drain()) {
      const t = ev.track;
      if (ev.type === 'down') {
        this.interacted = true;
        if (t.kind === 'touch' && input.touchCount() >= 3) {
          actions.toggleDebug = true;
          continue;
        }
        const c = m.carrier;
        const mate = c && c.team === 'HOME' ? m.teammateOf(c) : null;
        const kind = routePointerDown(t.pos, t.kind, t.button, {
          canvasW: DISPLAY.WIDTH,
          teammateScreen: mate ? cam.toScreen(mate.pos) : null,
          canPass: m.canPass(),
          canShoot: m.canShoot(),
          pauseRect: INPUT.PAUSE_BUTTON,
        });
        if (kind === 'PAUSE' || paused) {
          actions.togglePause = true;
          continue;
        }
        if (kind === 'PASS' && this.passId === null && this.shotId === null && !this.spaceAiming) {
          if (m.beginPassAim()) {
            this.passId = t.id;
            this.passStart = { ...t.pos };
          }
        } else if (kind === 'SHOT' && this.passId === null && this.shotId === null && !this.spaceAiming) {
          if (m.beginShotAim()) {
            this.shotId = t.id;
            this.shotStart = { ...t.pos };
          }
        } else if (kind === 'MOVE' && this.move === null) {
          this.move = { id: t.id, origin: { ...t.pos }, cur: { ...t.pos } };
        }
      } else if (ev.type === 'move') {
        if (t.id === this.passId) m.setPassPull(screenDirToWorld(sub(t.pos, this.passStart)));
        else if (t.id === this.shotId) {
          const a = slingshotToAim(t.pos.x - this.shotStart.x, t.pos.y - this.shotStart.y);
          m.setShotAim(a.u, a.h);
        } else if (this.move && t.id === this.move.id) {
          this.move.cur = { ...t.pos };
          // Floating stick: drag the origin along when the finger goes past the rim.
          const d = sub(this.move.cur, this.move.origin);
          const l = len(d);
          if (l > INPUT.JOYSTICK_RADIUS_PX) this.move.origin = sub(this.move.cur, scale(norm(d), INPUT.JOYSTICK_RADIUS_PX));
        }
      } else {
        if (t.id === this.passId) {
          m.setPassPull(screenDirToWorld(sub(t.pos, this.passStart)));
          m.releasePass();
          this.passId = null;
        } else if (t.id === this.shotId) {
          const a = slingshotToAim(t.pos.x - this.shotStart.x, t.pos.y - this.shotStart.y);
          m.setShotAim(a.u, a.h);
          m.releaseShot();
          this.shotId = null;
        } else if (this.move && t.id === this.move.id) {
          this.move = null;
        }
      }
    }

    // Keyboard.
    const pressed = input.takePressed();
    const released = input.takeReleased();
    const k = input.keysDown;
    if (pressed.has('Escape') || pressed.has('KeyP')) actions.togglePause = true;
    if (pressed.has('Backquote')) actions.toggleDebug = true;
    if (pressed.has('KeyR')) actions.reset = true;

    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (kx || ky) this.interacted = true;
    const keyMove = norm({ x: kx, y: ky });
    m.moveIntent = screenDirToWorld(kx || ky ? keyMove : this.move ? joystickVector(this.move.origin, this.move.cur) : vec());

    if (!paused) {
      if (pressed.has('Space') && !this.spaceAiming && this.passId === null && this.shotId === null && m.beginShotAim()) {
        this.spaceAiming = true;
        this.interacted = true;
      }
      if (this.spaceAiming && m.aim?.kind === 'SHOT' && input.hover) {
        const f = insetToFace(input.hover);
        m.setShotAim(f.u, f.h);
      }
      if (released.has('Space') && this.spaceAiming) {
        m.releaseShot();
        this.spaceAiming = false;
      }
    }

    return actions;
  }
}
