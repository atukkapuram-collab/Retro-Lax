/**
 * Turns raw pointer/keyboard input into match actions.
 *
 * Touch layout (landscape, attacking left to right):
 *   - touch starting on/near your teammate → pass (pull back like a slingshot, release)
 *   - on the goal view, while in shooting range → shot at that spot (drag to re-aim, hold for power)
 *   - elsewhere on the right half, in range → shot too; the reticle moves with the drag
 *   - left half → floating joystick
 * Mouse/keyboard: WASD/arrows move, left-drag from teammate passes, click or right-drag shoots,
 * or hold Space to charge and aim with the mouse over the goal close-up.
 */
import { CPU_ATTACK, DISPLAY, INPUT, PASS } from '../data/balance';
import { screenDirToWorld, type Camera } from '../core/camera';
import type { Input, PointerKind } from '../core/input';
import { dist, len, norm, scale, sub, vec, type Vec } from '../core/vec';
import { INSET_PANEL, INSET_TOUCH, insetToFace } from '../ui/inset';
import type { Match } from './match';
import type { FacePoint } from './entities';
import { clampDragAim, dragToAim } from './shooting';

export type GestureKind = 'PASS' | 'SHOT' | 'MOVE' | 'PAUSE' | 'NONE';

export interface RouteContext {
  canvasW: number;
  /** Where each teammate you could pass to is on screen. */
  teammates: { id: string; pos: Vec }[];
  canPass: boolean;
  canShoot: boolean;
  pauseRect: { x: number; y: number; w: number; h: number };
  /** A finger is already on the joystick, so another touch can't be meant for it. */
  moving: boolean;
}

function inRect(p: Vec, r: RouteContext['pauseRect']): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function onGoalView(p: Vec, ctx: RouteContext): boolean {
  // Near-misses count too, except on the left half with a free joystick: that's a thumb wanting to move.
  const slopOk = ctx.moving || p.x >= ctx.canvasW * INPUT.SHOOT_ZONE_START;
  return ctx.canShoot && inRect(p, slopOk ? INSET_TOUCH : INSET_PANEL);
}

/** The teammate a press at `p` would pass to: the closest one within reach. */
export function pickTeammate(p: Vec, ctx: RouteContext): string | null {
  if (!ctx.canPass) return null;
  let best: string | null = null;
  let bd = onGoalView(p, ctx) ? PASS.PICK_RADIUS_IN_GOAL_PX : PASS.PICK_RADIUS_PX;
  for (const t of ctx.teammates) {
    const d = dist(p, t.pos);
    if (d <= bd) {
      bd = d;
      best = t.id;
    }
  }
  return best;
}

/** Decide what a new pointer press means. Pure, so it is unit-tested. */
export function routePointerDown(p: Vec, kind: PointerKind, button: number, ctx: RouteContext): GestureKind {
  if (inRect(p, ctx.pauseRect)) return 'PAUSE';
  const onGoal = onGoalView(p, ctx);
  const nearMate = pickTeammate(p, ctx) !== null;
  if (kind === 'mouse') {
    if (button === 2) return ctx.canShoot ? 'SHOT' : 'NONE';
    if (button === 0 && nearMate) return 'PASS';
    if (button === 0 && onGoal) return 'SHOT';
    return 'NONE';
  }
  if (nearMate) return 'PASS';
  if (onGoal) return 'SHOT';
  if (p.x >= ctx.canvasW * INPUT.SHOOT_ZONE_START) return ctx.canShoot ? 'SHOT' : 'NONE';
  return 'MOVE';
}

/**
 * Where a shot gesture aims. Started on the goal view: right under the finger. Started
 * anywhere else: from the middle, moving with the drag.
 */
export function shotAim(start: Vec, cur: Vec): FacePoint {
  if (inRect(start, INSET_TOUCH)) return clampDragAim(insetToFace(cur));
  return dragToAim(cur.x - start.x, cur.y - start.y);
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
        const mates = c && c.team === 'HOME' ? m.teammatesOf(c) : [];
        const ctx: RouteContext = {
          canvasW: DISPLAY.WIDTH,
          teammates: mates.map((p) => ({ id: p.id, pos: cam.toScreen(p.pos) })),
          canPass: m.canPass(),
          canShoot: m.canShoot(),
          pauseRect: INPUT.PAUSE_BUTTON,
          moving: this.move !== null,
        };
        const kind = routePointerDown(t.pos, t.kind, t.button, ctx);
        if (kind === 'PAUSE' || paused) {
          actions.togglePause = true;
          continue;
        }
        // Team B's turn: any press moves it along. A left thumb still lands on the joystick, ready to run.
        if (m.cpu) m.tapThrough();
        else if (m.playTime < CPU_ATTACK.TAP_GUARD && kind !== 'MOVE') continue;
        if (kind === 'PASS' && this.passId === null && this.shotId === null && !this.spaceAiming) {
          const mateId = pickTeammate(t.pos, ctx);
          if (mateId && m.beginPassAim(mateId)) {
            this.passId = t.id;
            this.passStart = { ...t.pos };
          }
        } else if (kind === 'SHOT' && this.passId === null && this.shotId === null && !this.spaceAiming) {
          if (m.beginShotAim()) {
            this.shotId = t.id;
            this.shotStart = { ...t.start };
            const a = shotAim(this.shotStart, t.pos);
            m.setShotAim(a.u, a.h);
          }
        } else if (kind === 'MOVE' && this.move === null) {
          this.move = { id: t.id, origin: { ...t.pos }, cur: { ...t.pos } };
        }
      } else if (ev.type === 'move') {
        if (t.id === this.passId) m.setPassPull(screenDirToWorld(sub(t.pos, this.passStart)));
        else if (t.id === this.shotId) {
          const a = shotAim(this.shotStart, t.pos);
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
          const a = shotAim(this.shotStart, t.pos);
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
      if (m.cpu) {
        if (pressed.has('Space') || pressed.has('Enter')) m.tapThrough();
      } else if (pressed.has('Space') && !this.spaceAiming && this.passId === null && this.shotId === null && m.beginShotAim()) {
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
