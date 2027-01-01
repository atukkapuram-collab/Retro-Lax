/** Draws the field and everything on it with placeholder shapes. */
import { BALL, CHECK, DISPLAY, DODGE, FIELD, PASS } from '../data/balance';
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
  // The field looks the same from both ends, so it's always drawn as if you were attacking.
  cam.flipped = false;
  drawField(r, m, cam);
  // The goalie at the quiet end.
  const spare = cam.toScreen(m.flipped ? { x: GOAL_CENTER.x, y: GOAL_LINE_Y + 1.4 } : { x: GOAL_CENTER.x, y: FAR_GOAL_LINE_Y - 1.4 });
  r.fillCircle(spare.x, spare.y, 4, PALETTE.GOALIE);
  cam.flipped = m.flipped;
  // Shadows first so every body sits on top of them.
  for (const p of m.players) drawShadow(r, cam, p);
  const sorted = [...m.players].sort((a, b) => cam.toScreen(a.pos).y - cam.toScreen(b.pos).y);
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
  const inRange = !!c && c.role === 'ATT' && inShootingRange(c.pos);
  const g = cam.toScreen(m.flipped ? { x: GOAL_CENTER.x, y: FAR_GOAL_LINE_Y } : GOAL_CENTER);
  const turn = m.flipped ? Math.PI : 0;
  ctx.strokeStyle = inRange ? PALETTE.LINE_RANGE : PALETTE.LINE_FAINT;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.arc(g.x + 0.5, g.y + 0.5, FIELD.SHOOTING_RANGE * P, Math.PI / 2 + turn, (Math.PI * 3) / 2 + turn);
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

  // Stumbling: the body rocks and stars circle it.
  if (p.stun > 0) {
    const rock = Math.round(Math.sin(t * 22) * 2);
    r.fillCircle(s.x + rock, s.y + 1, rad, color);
    for (let i = 0; i < 3; i++) {
      const a = t * 9 + (i * Math.PI * 2) / 3;
      r.rect(s.x + Math.cos(a) * (rad + 2) - 1, s.y - rad - 2 + Math.sin(a) * 2, 2, 2, PALETTE.HIGHLIGHT);
    }
    return;
  }

  // Your dodge leaves ghosts behind.
  if (p.id === m.controlledId && m.dodging.time > 0) {
    for (let i = 3; i >= 1; i--) {
      const g = cam.toScreen({ x: p.pos.x - m.dodging.dir.x * i * 0.8, y: p.pos.y - m.dodging.dir.y * i * 0.8 });
      r.fillCircle(g.x, g.y, rad, `rgba(120,170,255,${((0.5 / i) * m.dodging.time) / DODGE.TIME})`);
    }
  }

  // Your lunge does too; bodying up shows as a solid brace.
  if (m.flipped && p.id === m.controlledId) {
    const g = m.stopping;
    if (g.lunge > 0) {
      for (let i = 3; i >= 1; i--) {
        const at = cam.toScreen({ x: p.pos.x - g.dir.x * i * 0.9, y: p.pos.y - g.dir.y * i * 0.9 });
        r.fillCircle(at.x, at.y, rad, `rgba(120,170,255,${0.5 / i})`);
      }
    }
    if (g.body) r.strokeCircle(s.x, s.y, rad + 3, PALETTE.HIGHLIGHT);
  }

  // Team B's tells: planting for a dodge (yellow, leaning that way) or winding up a shot (red).
  const tell = m.flipped && p === m.carrier ? m.attack : null;
  if (tell?.tell || tell?.windup != null) {
    const color = tell.tell ? PALETTE.HIGHLIGHT : PALETTE.BAD;
    r.strokeCircle(s.x, s.y, rad + 2, Math.floor(t * 16) % 2 === 0 ? '#ffffff' : color);
    drawText(r.ctx, '!', s.x + 1, s.y - rad - 11, color, { align: 'center' });
    if (tell.tell) {
      const to = cam.toScreen({ x: p.pos.x + tell.tell.dir.x * 2.6, y: p.pos.y + tell.tell.dir.y * 2.6 });
      r.line(s.x, s.y, to.x, to.y, color);
    }
  }

  // Stick: from the body to the stick head (where a carried ball sits).
  let head = cam.toScreen(carryPos(p), BALL.CARRY_Z);
  let stick = PALETTE.STICK;
  if (m.flipped && p.id === m.controlledId && m.stopping.lunge > 0) {
    head = cam.toScreen({ x: p.pos.x + m.stopping.dir.x * 2.1, y: p.pos.y + m.stopping.dir.y * 2.1 }, BALL.CARRY_Z);
    stick = '#ffffff';
  } else if (p.poke) {
    // Winding up, the stick pulls back and flashes. Then it jabs.
    const windup = p.poke.phase === 'WINDUP';
    const jab = !windup && p.poke.time > CHECK.RECOVER - 0.15;
    const reach = windup ? -1.7 : jab ? 2.2 : 0.9;
    head = cam.toScreen({ x: p.pos.x + p.facing.x * reach, y: p.pos.y + p.facing.y * reach }, BALL.CARRY_Z);
    if (windup) {
      stick = Math.floor(p.poke.time * 16) % 2 === 0 ? '#ffffff' : PALETTE.HIGHLIGHT;
      r.strokeCircle(s.x, s.y, rad + 2, stick);
      drawText(r.ctx, '!', s.x + 1, s.y - rad - 11, PALETTE.HIGHLIGHT, { align: 'center' });
    }
  }
  r.line(s.x, s.y - 1, head.x, head.y, stick);

  r.fillCircle(s.x, s.y, rad, color);
  if (p.id === m.controlledId) r.strokeCircle(s.x, s.y, rad + 1, '#ffffff');
  if (p.cutting && Math.floor(t * 8) % 2 === 0) r.strokeCircle(s.x, s.y, rad + 2, PALETTE.HIGHLIGHT);

  r.rect(head.x - 1, head.y - 1, p.poke ? 3 : 2, p.poke ? 3 : 2, stick);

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
  // On a faceoff it sits right on the white midfield line: outline it so it shows.
  if (m.state === 'FACEOFF') r.rect(s.x - 2, s.y - 2, 4, 4, '#1b2a1b');
  r.rect(s.x - 1, s.y - 1, 2, 2, PALETTE.BALL);
}
