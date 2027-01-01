/**
 * Turns raw pointer/keyboard input into match actions.
 *
 * Touch layout (landscape, attacking left to right):
 *   - right half → pass: slide back like a slingshot, farther = longer and harder, release to throw
 *     tap → dodge the way the joystick is pushing
 *     in shooting range, hold still instead → shot: keep holding for power, slide to aim, release to shoot
 *     held on the goal view, the shot aims at that spot
 *   - left half → floating joystick
 * On defense, the right half is: tap → poke, hold still → body up, swipe → lunge that way.
 * When a shot is coming, a swipe anywhere is the goalie's dive.
 * Mouse/keyboard: WASD/arrows move, left-drag passes, left-click or E dodges, left-hold or right-drag shoots,
 * or hold Space to charge (on defense: E or click pokes, hold Space or click bodies up, drag or Shift lunges;
 * on a shot, Space or Shift dives the way you're pushing) and aim with the mouse over the goal close-up.
 */
import { CPU_ATTACK, DISPLAY, INPUT, PASS } from '../data/balance';
import { screenDirToWorld } from '../core/camera';
import type { Input, PointerKind } from '../core/input';
import { len, norm, scale, sub, vec, type Vec } from '../core/vec';
import { INSET_PANEL, insetToFace } from '../ui/inset';
import type { Match } from './match';
import { anchorDrag, clampDragAim, dragToAim } from './shooting';

export type GestureKind = 'PASS' | 'SHOT' | 'MOVE' | 'PAUSE' | 'NONE';

export interface RouteContext {
  canvasW: number;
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
  if (kind === 'mouse') {
    if (button === 2) return ctx.canShoot ? 'SHOT' : 'NONE';
    if (button !== 0) return 'NONE';
    return ctx.canPass ? 'PASS' : 'NONE';
  }
  const onGoal = ctx.canShoot && inRect(p, INSET_PANEL);
  if (onGoal || p.x >= ctx.canvasW * INPUT.ACTION_ZONE_START) return ctx.canPass ? 'PASS' : 'NONE';
  return 'MOVE';
}

/** A pointer aiming a shot. */
interface ShotGesture {
  id: number;
  start: Vec;
  /** Pressed on the goal view: aims right under the finger. Otherwise from the middle, moving with the drag. */
  direct: boolean;
}

interface PassGesture {
  id: number;
  start: Vec;
  cur: Vec;
  /** The finger has slid, so this is a pass for good. Until then, holding still turns it into a shot. */
  slid: boolean;
  /** Pressed on the goal view while in range: a shot would aim right there. */
  onGoal: boolean;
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
  toggleDefense: boolean;
}

/** A press on defense that hasn't decided what it is yet, or is bodying up. */
interface StopGesture {
  id: number;
  start: Vec;
  time: number;
  /** Began before the current shot was taken, so its slide so far doesn't count toward the save. */
  saving: boolean;
}

export class Controls {
  move: { id: number; origin: Vec; cur: Vec } | null = null;
  /** The slide that is aiming a pass: where it started and where the finger is now. */
  pass: PassGesture | null = null;
  private shot: ShotGesture | null = null;
  private stop: StopGesture | null = null;
  private wasDefending = false;
  private spaceAiming = false;
  /** True once the player has done anything (hides hints sooner). */
  interacted = false;

  /** A press that hasn't slid yet: it may still become a shot. */
  get undecided(): boolean {
    return this.pass !== null && !this.pass.slid;
  }

  reset(): void {
    this.move = null;
    this.pass = null;
    this.shot = null;
    this.stop = null;
    this.spaceAiming = false;
  }

  /** A finger moving on defense: far enough is a swipe, which lunges or dives and ends the press. */
  private slideStop(m: Match, g: StopGesture, cur: Vec): void {
    if (m.saving && !g.saving) {
      g.saving = true;
      g.start = { ...cur };
    }
    const d = sub(cur, g.start);
    if (len(d) < (m.saving ? INPUT.SWIPE_SAVE_PX : INPUT.SWIPE_PX)) return;
    m.setBody(false);
    if (m.saving) m.dive({ x: d.x, y: -d.y });
    else m.lunge(this.toField(m, d));
    this.stop = null;
  }

  /** Screen direction → field direction, for whichever way the field is being shown. */
  private toField(m: Match, d: Vec): Vec {
    return scale(screenDirToWorld(d), m.flipped ? -1 : 1);
  }

  private slidePass(m: Match, pass: PassGesture, cur: Vec): void {
    const pull = sub(cur, pass.start);
    this.pass = { ...pass, cur: { ...cur }, slid: pass.slid || len(pull) >= PASS.MIN_PULL_PX };
    m.setPassPull(screenDirToWorld(pull));
  }

  private aimShot(m: Match, shot: ShotGesture, cur: Vec): void {
    if (!shot.direct) shot.start = anchorDrag(shot.start, cur);
    const a = shot.direct ? clampDragAim(insetToFace(cur)) : dragToAim(cur.x - shot.start.x, cur.y - shot.start.y);
    this.shot = shot;
    m.setShotAim(a.u, a.h);
  }

  update(input: Input, m: Match, paused: boolean): ControlActions {
    const actions: ControlActions = { togglePause: false, toggleDebug: false, reset: false, toggleDefense: false };

    // The ball changed hands: a press from before doesn't carry over.
    if (m.canDefend() !== this.wasDefending) {
      this.wasDefending = m.canDefend();
      this.stop = null;
      m.setBody(false);
    }

    // A gesture whose aim ended on its own (auto-release, play over) stops steering anything.
    if (!m.aim) {
      this.pass = null;
      this.shot = null;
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
        const ctx: RouteContext = {
          canvasW: DISPLAY.WIDTH,
          canPass: m.canPass(),
          canShoot: m.canShoot(),
          pauseRect: INPUT.PAUSE_BUTTON,
        };
        const kind = routePointerDown(t.start, t.kind, t.button, ctx);
        if (paused && inRect(t.start, INPUT.DEFENSE_TOGGLE)) {
          actions.toggleDefense = true;
          continue;
        }
        if (kind === 'PAUSE' || paused) {
          actions.togglePause = true;
          continue;
        }
        // Team B's turn, faceoffs, breaks and the final screen: any press counts. A left thumb still lands on
        // the joystick, ready to run.
        if (m.tapsThrough) m.tapThrough();
        else if (m.playTime < CPU_ATTACK.TAP_GUARD && kind !== 'MOVE') continue;
        if (m.canDefend() && !this.stop && (kind !== 'MOVE' || m.saving)) {
          if (t.button === 0) this.stop = { id: t.id, start: { ...t.start }, time: m.realTime, saving: m.saving };
        } else if (kind === 'PASS' && !this.pass && !this.shot && !this.spaceAiming) {
          // Measured from the press itself: a fast flick may already have moved on by now.
          if (m.beginPassAim()) this.slidePass(m, { id: t.id, start: { ...t.start }, cur: { ...t.start }, slid: false, onGoal: ctx.canShoot && inRect(t.start, INSET_PANEL) }, t.pos);
        } else if (kind === 'SHOT' && !this.pass && !this.shot && !this.spaceAiming) {
          if (m.beginShotAim()) this.aimShot(m, { id: t.id, start: { ...t.start }, direct: inRect(t.start, INSET_PANEL) }, t.pos);
        } else if (kind === 'MOVE' && this.move === null) {
          this.move = { id: t.id, origin: { ...t.pos }, cur: { ...t.pos } };
        }
      } else if (ev.type === 'move') {
        if (this.stop && t.id === this.stop.id) this.slideStop(m, this.stop, t.pos);
        else if (this.pass && t.id === this.pass.id) this.slidePass(m, this.pass, t.pos);
        else if (this.shot && t.id === this.shot.id) this.aimShot(m, this.shot, t.pos);
        else if (this.move && t.id === this.move.id) {
          this.move.cur = { ...t.pos };
          // Floating stick: drag the origin along when the finger goes past the rim.
          const d = sub(this.move.cur, this.move.origin);
          const l = len(d);
          if (l > INPUT.JOYSTICK_RADIUS_PX) this.move.origin = sub(this.move.cur, scale(norm(d), INPUT.JOYSTICK_RADIUS_PX));
        }
      } else {
        if (this.stop && t.id === this.stop.id) {
          const g = this.stop;
          this.slideStop(m, g, t.pos); // a fast flick may only show up on release
          if (this.stop && !m.saving && !m.stopping.body && m.realTime - g.time < INPUT.TAP_TIME) m.poke();
          m.setBody(false);
          this.stop = null;
        } else if (this.pass && t.id === this.pass.id) {
          this.slidePass(m, this.pass, t.pos);
          const tap = !this.pass.slid && m.aim?.kind === 'PASS' && m.aim.realTime < INPUT.TAP_TIME;
          m.releasePass();
          this.pass = null;
          if (tap) m.dodge();
        } else if (this.shot && t.id === this.shot.id) {
          this.aimShot(m, this.shot, t.pos);
          m.releaseShot();
          this.shot = null;
        } else if (this.move && t.id === this.move.id) {
          this.move = null;
        }
      }
    }

    // Held still long enough in range: it's a shot, aimed from wherever the finger is now.
    const p = this.pass;
    if (p && !p.slid && !paused && m.aim?.kind === 'PASS' && m.aim.realTime >= INPUT.SHOT_HOLD_TIME && m.passToShot()) {
      this.pass = null;
      this.aimShot(m, { id: p.id, start: { ...p.cur }, direct: p.onGoal }, p.cur);
    }

    if (this.stop && !paused && !m.saving && m.realTime - this.stop.time >= INPUT.BODY_HOLD_TIME) m.setBody(true);

    // Keyboard.
    const pressed = input.takePressed();
    const released = input.takeReleased();
    const k = input.keysDown;
    if (pressed.has('Escape') || pressed.has('KeyP')) actions.togglePause = true;
    if (pressed.has('Backquote')) actions.toggleDebug = true;
    if (pressed.has('KeyR')) actions.reset = true;
    if (paused && pressed.has('KeyT')) actions.toggleDefense = true;

    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (kx || ky) this.interacted = true;
    const keyMove = norm({ x: kx, y: ky });
    const stick = kx || ky ? keyMove : this.move ? joystickVector(this.move.origin, this.move.cur) : vec();
    m.moveIntent = this.toField(m, stick);

    if (!paused) {
      if (m.tapsThrough) {
        if (pressed.has('Space') || pressed.has('Enter')) m.tapThrough();
      } else if (m.canDefend()) {
        const shift = pressed.has('ShiftLeft') || pressed.has('ShiftRight');
        if (m.saving) {
          if (shift || pressed.has('Space')) m.dive({ x: stick.x, y: -stick.y });
        } else {
          if (pressed.has('KeyE')) m.poke();
          if (shift) m.lunge(m.moveIntent);
          if (pressed.has('Space')) m.setBody(true);
          if (released.has('Space')) m.setBody(false);
        }
      } else if (pressed.has('Space') && !this.spaceAiming && !this.pass && !this.shot && m.beginShotAim()) {
        this.spaceAiming = true;
        this.interacted = true;
      }
      if (pressed.has('KeyE')) m.dodge();
      if (this.spaceAiming && m.aim?.kind === 'SHOT' && input.hover) {
        const f = clampDragAim(insetToFace(input.hover));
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
