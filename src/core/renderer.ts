import { DISPLAY } from '../data/balance';
import type { Vec } from './vec';

export interface ScreenFit {
  /** CSS size of the canvas before any rotation. */
  width: number;
  height: number;
  /** True when the game is drawn sideways, so an upright phone has to be tilted to play. */
  rotated: boolean;
}

/** Fits the landscape canvas to the viewport. Phones held upright get it turned a quarter clockwise. */
export function fitScreen(vw: number, vh: number, dpr: number, isTouch: boolean): ScreenFit {
  const rotated = isTouch && vh > vw;
  const availW = (rotated ? vh : vw) * dpr;
  const availH = (rotated ? vw : vh) * dpr;
  // Largest whole-number scale in device pixels; fall back to a fractional fit if the screen is tiny.
  let scale = Math.floor(Math.min(availW / DISPLAY.WIDTH, availH / DISPLAY.HEIGHT));
  if (scale < 1) scale = Math.min(availW / DISPLAY.WIDTH, availH / DISPLAY.HEIGHT);
  return { width: (DISPLAY.WIDTH * scale) / dpr, height: (DISPLAY.HEIGHT * scale) / dpr, rotated };
}

/** Position inside the canvas's on-screen box (0..1 each way) → canvas pixels, undoing the rotation. */
export function boxToCanvas(fx: number, fy: number, rotated: boolean): Vec {
  return rotated ? { x: fy * DISPLAY.WIDTH, y: (1 - fx) * DISPLAY.HEIGHT } : { x: fx * DISPLAY.WIDTH, y: fy * DISPLAY.HEIGHT };
}

/**
 * Owns the 320×180 canvas. The backing store never changes size: CSS scales it up by a
 * whole number of device pixels (nearest-neighbor via `image-rendering: pixelated`) and the
 * page background letterboxes the rest.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly W = DISPLAY.WIDTH;
  readonly H = DISPLAY.HEIGHT;
  private rotated = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    canvas.width = this.W;
    canvas.height = this.H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    ctx.imageSmoothingEnabled = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const fit = fitScreen(vw, vh, dpr, window.matchMedia('(pointer: coarse)').matches);
    this.rotated = fit.rotated;
    this.canvas.style.width = `${fit.width}px`;
    this.canvas.style.height = `${fit.height}px`;
    this.canvas.style.transform = fit.rotated ? 'rotate(90deg)' : '';
  }

  /** Browser client coordinates → internal canvas pixels. */
  clientToCanvas(cx: number, cy: number): Vec {
    const r = this.canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return { x: 0, y: 0 }; // not laid out yet
    return boxToCanvas((cx - r.left) / r.width, (cy - r.top) / r.height, this.rotated);
  }

  clear(color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, this.W, this.H);
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  strokeRect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
  }

  fillCircle(x: number, y: number, r: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(Math.round(x), Math.round(y), r, 0, Math.PI * 2);
    ctx.fill();
  }

  strokeCircle(x: number, y: number, r: number, color: string, dash: number[] = []): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(Math.round(x) + 0.5, Math.round(y) + 0.5, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  strokeEllipse(x: number, y: number, rx: number, ry: number, color: string): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(Math.round(x) + 0.5, Math.round(y) + 0.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, dash: number[] = []): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
