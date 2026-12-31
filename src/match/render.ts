/** Draws the field and everything on it with placeholder shapes. */
import { BALL, DISPLAY, FIELD, PASS } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Camera } from '../core/camera';
import type { Renderer } from '../core/renderer';
import type { Vec } from '../core/vec';
import { drawText } from '../ui/pixelFont';
import type { Player } from './entities';
import {
  FAR_GOAL_LINE_Y,
  FAR_RESTRAINING_Y,
  GOAL_CENTER,
  GOAL_HALF_WIDTH,
  GOAL_LINE_Y,
  MIDFIELD_Y,
  RESTRAINING_Y,
  inShootingRange,
} from './field';
import type { Match } from './match';
import { carryPos } from './physics';

const P = DISPLAY.PIXELS_PER_YARD;

export function drawMatch(r: Renderer, m: Match, cam: Camera, t: number): void {
  drawField(r, m, cam);
  // Shadows first so every body sits on top of them.
  for (const p of m.players) drawShadow(r, cam, p);
  const sorted = [...m.players].sort((a, b) => a.pos.x - b.pos.x) // world x runs down the screen;
  for (const p of sorted) drawPlayer(r, m, cam, p, t);
  drawPassPreview(r, m, cam);
  drawBall(r, m, cam);
}

function wl(r: Renderer, cam: Camera, a: Vec, b: Vec, color: string, dash: number[] = []): void {
  const s = cam.toScreen(a);
  const e = cam.toScreen(b);
  r.line(s.x, s.y, e.x, e.y, color, dash);
}

function drawField(r: Renderer, m: Match, cam: Camera): void {
  const ctx = r.ctx;
  r.clear(PALETTE.OUT);

  // Mowed stripes every 5 yd, to show motion.
  for (let y = 0; y < FIELD.LENGTH; y += 5) {
    const a = cam.toScreen({ x: 0, y });
    const b = cam.toScreen({ x: FIELD.WIDTH, y: Math.min(FIELD.LENGTH, y + 5) });
    if (a.x < 0 || b.x > DISPLAY.WIDTH) continue;
    ctx.fillStyle = (y / 5) % 2 === 0 ? PALETTE.TURF_A : PALETTE.TURF_B;
    ctx.fillRect(b.x, a.y, a.x - b.x, b.y - a.y);
  }

  // Boundary, restraining lines, midfield.
  const W = FIELD.WIDTH;
  const L = FIELD.LENGTH;
  wl(r, cam, { x: 0, y: 0 }, { x: W, y: 0 }, PALETTE.LINE);
  wl(r, cam, { x: 0, y: L }, { x: W, y: L }, PALETTE.LINE);
  wl(r, cam, { x: 0, y: 0 }, { x: 0, y: L }, PALETTE.LINE);
  wl(r, cam, { x: W, y: 0 }, { x: W, y: L }, PALETTE.LINE);
  wl(r, cam, { x: 0, y: RESTRAINING_Y }, { x: W, y: RESTRAINING_Y }, PALETTE.LINE);
  wl(r, cam, { x: 0, y: FAR_RESTRAINING_Y }, { x: W, y: FAR_RESTRAINING_Y }, PALETTE.LINE);
  wl(r, cam, { x: 0, y: MIDFIELD_Y }, { x: W, y: MIDFIELD_Y }, PALETTE.LINE);

  // Shooting arc around the attacked goal (front half only); brighter when you're in range.
  const c = m.carrier;
  const inRange = !!c && c.team === 'HOME' && inShootingRange(c.pos);
  const g = cam.toScreen(GOAL_CENTER);
  ctx.strokeStyle = inRange ? PALETTE.LINE_RANGE : PALETTE.LINE_FAINT;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.arc(g.x + 0.5, g.y + 0.5, FIELD.SHOOTING_RANGE * P, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawGoal(r, cam, GOAL_LINE_Y, -1);
  drawGoal(r, cam, FAR_GOAL_LINE_Y, 1);
}

/** `back` = which way the net extends (−1 = toward y=0). */
function drawGoal(r: Renderer, cam: Camera, lineY: number, back: number): void {
  const center = { x: GOAL_CENTER.x, y: lineY };
  const s = cam.toScreen(center);
  r.strokeCircle(s.x, s.y, FIELD.CREASE_RADIUS * P, PALETTE.LINE);
  const lp = cam.toScreen({ x: center.x - GOAL_HALF_WIDTH, y: lineY });
  const rp = cam.toScreen({ x: center.x + GOAL_HALF_WIDTH, y: lineY });
  const tip = cam.toScreen({ x: center.x, y: lineY + back * FIELD.GOAL_DEPTH });
  const ctx = r.ctx;
  ctx.fillStyle = PALETTE.NET;
  ctx.beginPath();
  ctx.moveTo(lp.x, lp.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(rp.x, rp.y + 1);
  ctx.closePath();
  ctx.fill();
  r.line(lp.x, lp.y, rp.x, rp.y, PALETTE.LINE);
  r.rect(lp.x - 1, lp.y - 1, 2, 2, '#ffffff');
  r.rect(rp.x - 1, rp.y, 2, 2, '#ffffff');
}

function drawShadow(r: Renderer, cam: Camera, p: Player): void {
  const s = cam.toScreen(p.pos);
  const rad = Math.round(p.radius * P);
  r.ctx.fillStyle = PALETTE.SHADOW;
  r.ctx.beginPath();
  r.ctx.ellipse(s.x, s.y + rad - 1, rad, Math.max(1, rad * 0.45), 0, 0, Math.PI * 2);
  r.ctx.fill();
}

function drawPlayer(r: Renderer, m: Match, cam: Camera, p: Player, t: number): void {
  const s = cam.toScreen(p.pos);
  const rad = Math.max(2, Math.round(p.radius * P));
  const color = p.role === 'GOALIE' ? PALETTE.GOALIE : p.team === 'HOME' ? PALETTE.HOME : PALETTE.AWAY;

  // Stick: from the body to the stick head (where a carried ball sits).
  const head = cam.toScreen(carryPos(p), BALL.CARRY_Z);
  r.line(s.x, s.y - 1, head.x, head.y, PALETTE.STICK);

  r.fillCircle(s.x, s.y, rad, color);
  if (p.id === m.controlledId) r.strokeCircle(s.x, s.y, rad + 1, '#ffffff');
  if (p.cutting && Math.floor(t * 8) % 2 === 0) r.strokeCircle(s.x, s.y, rad + 2, PALETTE.HIGHLIGHT);

  r.rect(head.x - 1, head.y - 1, 2, 2, PALETTE.STICK);

  if (p.callTimer > 0) drawText(r.ctx, '!', s.x + 1, s.y - rad - 8, PALETTE.HIGHLIGHT, { align: 'center' });
}

function drawPassPreview(r: Renderer, m: Match, cam: Camera): void {
  const pv = m.passPreview();
  if (!pv) return;
  for (let i = 1; i < pv.points.length; i += 1) {
    const pt = pv.points[i];
    const s = cam.toScreen({ x: pt.x, y: pt.y }, Math.max(0, pt.z));
    r.rect(s.x, s.y, 1, 1, i % 2 === 0 ? '#ffffff' : 'rgba(255,255,255,0.5)');
  }
  // Who will go for it.
  const rs = cam.toScreen(pv.receiver.pos);
  r.strokeCircle(rs.x, rs.y, Math.round(pv.receiver.radius * P) + 2, PALETTE.HIGHLIGHT);
  const ts = cam.toScreen(pv.target);
  r.strokeCircle(ts.x, ts.y, PASS.CATCH_RADIUS * P, 'rgba(255,255,255,0.7)', [2, 2]);
  r.rect(ts.x - 1, ts.y, 3, 1, '#ffffff');
  r.rect(ts.x, ts.y - 1, 1, 3, '#ffffff');
}

function drawBall(r: Renderer, m: Match, cam: Camera): void {
  const b = m.ball;
  // Trail.
  b.trail.forEach((pt, i) => {
    const s = cam.toScreen({ x: pt.x, y: pt.y }, pt.z);
    const a = ((i + 1) / b.trail.length) * 0.5;
    r.rect(s.x, s.y, 1, 1, `rgba(255,246,200,${a.toFixed(2)})`);
  });
  const g = cam.toScreen(b.pos);
  r.rect(g.x - 1, g.y, 3, 1, PALETTE.SHADOW);
  const s = cam.toScreen(b.pos, b.z);
  r.rect(s.x - 1, s.y - 1, 2, 2, PALETTE.BALL);
}
