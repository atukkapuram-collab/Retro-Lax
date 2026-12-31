import { DISPLAY } from '../data/balance';
import type { Vec } from './vec';

/**
 * Owns the 180×320 canvas. The backing store never changes size: CSS scales it up by a
 * whole number of device pixels (nearest-neighbor via `image-rendering: pixelated`) and the
 * page background letterboxes the rest.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly W = DISPLAY.WIDTH;
  readonly H = DISPLAY.HEIGHT;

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
    // Largest whole-number scale in device pixels; fall back to a fractional fit if the screen is tiny.
    let scale = Math.floor(Math.min((vw * dpr) / this.W, (vh * dpr) / this.H));
    if (scale < 1) scale = Math.min((vw * dpr) / this.W, (vh * dpr) / this.H);
    this.canvas.style.width = `${(this.W * scale) / dpr}px`;
    this.canvas.style.height = `${(this.H * scale) / dpr}px`;
  }

  /** Browser client coordinates → internal canvas pixels. */
  clientToCanvas(cx: number, cy: number): Vec {
    const r = this.canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return { x: 0, y: 0 }; // not laid out yet
    return { x: ((cx - r.left) / r.width) * this.W, y: ((cy - r.top) / r.height) * this.H };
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
