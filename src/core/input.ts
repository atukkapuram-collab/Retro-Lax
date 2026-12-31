import type { Vec } from './vec';

export type PointerKind = 'mouse' | 'touch' | 'pen';

export interface PointerTrack {
  id: number;
  kind: PointerKind;
  button: number;
  start: Vec;
  pos: Vec;
  startTime: number;
}

export interface PointerEvt {
  type: 'down' | 'move' | 'up';
  track: PointerTrack;
}

const BLOCKED_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * Raw input. Pointer Events cover mouse, touch and pen with one API; each finger has its own
 * pointerId, so several simultaneous touches (move + pass) just work.
 * Coordinates are internal canvas pixels.
 */
export class Input {
  readonly pointers = new Map<number, PointerTrack>();
  readonly keysDown = new Set<string>();
  hover: Vec | null = null;
  lastKind: PointerKind = 'ontouchstart' in window ? 'touch' : 'mouse';

  private queue: PointerEvt[] = [];
  private pressed = new Set<string>();
  private released = new Set<string>();

  constructor(
    el: HTMLElement,
    private toCanvas: (cx: number, cy: number) => Vec,
  ) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* some browsers refuse capture for synthetic events */
      }
      const pos = this.toCanvas(e.clientX, e.clientY);
      const kind = (e.pointerType || 'mouse') as PointerKind;
      this.lastKind = kind;
      if (kind === 'mouse') this.hover = pos;
      const track: PointerTrack = { id: e.pointerId, kind, button: e.button, start: pos, pos: { ...pos }, startTime: performance.now() };
      this.pointers.set(e.pointerId, track);
      this.queue.push({ type: 'down', track });
    });

    el.addEventListener('pointermove', (e) => {
      const pos = this.toCanvas(e.clientX, e.clientY);
      if (e.pointerType === 'mouse') this.hover = pos;
      const track = this.pointers.get(e.pointerId);
      if (track) {
        track.pos = pos;
        this.queue.push({ type: 'move', track });
      }
    });

    const end = (e: PointerEvent) => {
      const track = this.pointers.get(e.pointerId);
      if (!track) return;
      track.pos = this.toCanvas(e.clientX, e.clientY);
      this.pointers.delete(e.pointerId);
      this.queue.push({ type: 'up', track });
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (BLOCKED_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keysDown.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('blur', () => {
      for (const k of this.keysDown) this.released.add(k);
      this.keysDown.clear();
    });
    // iOS Safari pinch-zoom guard.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  /** Pointer events since the last call. */
  drain(): PointerEvt[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  /** Keys pressed since the last call. */
  takePressed(): Set<string> {
    const s = this.pressed;
    this.pressed = new Set();
    return s;
  }

  /** Keys released since the last call. */
  takeReleased(): Set<string> {
    const s = this.released;
    this.released = new Set();
    return s;
  }

  touchCount(): number {
    let n = 0;
    for (const p of this.pointers.values()) if (p.kind === 'touch') n++;
    return n;
  }
}
