/** Score line, result pops, the goal close-up while shooting, joystick, hints, pause and debug. */
import { DISPLAY, HUD, INPUT, SHOT } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Renderer } from '../core/renderer';
import type { Vec } from '../core/vec';
import type { FacePoint } from '../match/entities';
import type { Match } from '../match/match';
import { faceToInset, INSET_FRAME_H, INSET_FRAME_W, INSET_PANEL, INSET_TOP } from './inset';
import { drawText } from './pixelFont';

export interface HudOptions {
  fps: number;
  debug: boolean;
  paused: boolean;
  joystick: { origin: Vec; cur: Vec } | null;
  hints: string[] | null;
  rangeHint: string | null;
}

const W = DISPLAY.WIDTH;
const H = DISPLAY.HEIGHT;

export function drawHud(r: Renderer, m: Match, o: HudOptions): void {
  const ctx = r.ctx;

  // Bullet-time frame.
  if (m.timeScale() < 1) {
    r.strokeRect(0, 0, W, H, PALETTE.BULLET);
    r.strokeRect(1, 1, W - 2, H - 2, PALETTE.BULLET);
  }

  // Top bar.
  r.rect(0, 0, W, 15, 'rgba(0,0,0,0.45)');
  drawText(ctx, `GOALS ${m.stats.goals}  SHOTS ${m.stats.shots}  SAVES ${m.stats.saves}`, 3, 5, PALETTE.TEXT);
  const pb = INPUT.PAUSE_BUTTON;
  r.strokeRect(pb.x, pb.y, pb.w, pb.h, PALETTE.TEXT);
  r.rect(pb.x + 5, pb.y + 3, 2, pb.h - 6, PALETTE.TEXT);
  r.rect(pb.x + 9, pb.y + 3, 2, pb.h - 6, PALETTE.TEXT);

  // Goal close-up while aiming or while the shot is in the air.
  const pv = m.shotPreview();
  const flight = m.ball.shot;
  if (pv) drawInset(r, pv.goalieFace, pv.aim, pv.spread, pv.power, pv.type, null);
  else if (flight) drawInset(r, flight.goalieFace, flight.aim, null, null, flight.type, flight.final);

  // Joystick.
  if (o.joystick) {
    r.strokeCircle(o.joystick.origin.x, o.joystick.origin.y, INPUT.JOYSTICK_RADIUS_PX, PALETTE.JOYSTICK);
    r.fillCircle(o.joystick.cur.x, o.joystick.cur.y, 5, PALETTE.JOYSTICK);
  }

  // Result and event pops.
  let smallRow = 0;
  for (const p of m.pops) {
    const k = p.ttl / p.life;
    const rise = (1 - k) * 8;
    if (p.big) drawText(ctx, p.text, W / 2, 140 - rise, p.color, { scale: 3, align: 'center' });
    else drawText(ctx, p.text, W / 2, 175 + smallRow++ * 8 - rise, p.color, { align: 'center' });
  }

  // Hints.
  if (o.rangeHint && !pv && !flight) drawText(ctx, o.rangeHint, W - 3, H - 10, PALETTE.HIGHLIGHT, { align: 'right' });
  if (o.hints) {
    const y0 = H - 12 - o.hints.length * 8 - (o.rangeHint ? 8 : 0);
    r.rect(0, y0 - 3, W, o.hints.length * 8 + 4, 'rgba(0,0,0,0.45)');
    o.hints.forEach((h, i) => drawText(ctx, h, W / 2, y0 + i * 8, PALETTE.TEXT, { align: 'center' }));
  }

  if (o.debug) drawDebug(r, m, o.fps);

  if (o.paused) {
    r.rect(0, 0, W, H, 'rgba(0,0,0,0.6)');
    drawText(ctx, 'PAUSED', W / 2, 140, PALETTE.TEXT, { scale: 3, align: 'center' });
    drawText(ctx, 'TAP, ESC OR P TO RESUME', W / 2, 165, PALETTE.TEXT, { align: 'center' });
    drawText(ctx, 'R = RESET PLAY   ` = DEBUG', W / 2, 177, PALETTE.NEUTRAL, { align: 'center' });
  }
}

function drawInset(
  r: Renderer,
  goalieFace: FacePoint,
  aim: FacePoint,
  spread: number | null,
  power: number | null,
  type: string,
  final: FacePoint | null,
): void {
  const ctx = r.ctx;
  const pnl = INSET_PANEL;
  r.rect(pnl.x, pnl.y, pnl.w, pnl.h, PALETTE.PANEL);
  // Turf strip.
  r.rect(pnl.x, HUD.INSET_BOTTOM, pnl.w, pnl.y + pnl.h - HUD.INSET_BOTTOM, PALETTE.TURF_A);
  // Net mesh.
  const left = HUD.INSET_CX - INSET_FRAME_W / 2;
  ctx.fillStyle = 'rgba(220,230,240,0.18)';
  for (let x = 0; x < INSET_FRAME_W; x += 4) ctx.fillRect(left + x, INSET_TOP, 1, INSET_FRAME_H);
  for (let y = 0; y < INSET_FRAME_H; y += 4) ctx.fillRect(left, INSET_TOP + y, INSET_FRAME_W, 1);
  // Frame: posts and crossbar.
  r.rect(left - 2, INSET_TOP - 2, 2, INSET_FRAME_H + 2, '#ffffff');
  r.rect(left + INSET_FRAME_W, INSET_TOP - 2, 2, INSET_FRAME_H + 2, '#ffffff');
  r.rect(left - 2, INSET_TOP - 2, INSET_FRAME_W + 4, 2, '#ffffff');

  // Goalie silhouette centered on their face point; the stick head is the face point itself.
  const gp = faceToInset(goalieFace);
  const bodyW = 12;
  const bodyTop = faceToInset({ u: 0, h: 0.8 }).y;
  const gx = faceToInset({ u: goalieFace.u * 0.6, h: 0 }).x; // body lags the stick a little
  r.rect(gx - bodyW / 2, bodyTop, bodyW, HUD.INSET_BOTTOM - bodyTop, 'rgba(243,154,30,0.75)');
  r.fillCircle(gx, bodyTop - 4, 4, 'rgba(243,154,30,0.9)');
  r.line(gx, bodyTop + 6, gp.x, gp.y, PALETTE.STICK);
  r.strokeRect(gp.x - 3, gp.y - 3, 7, 7, PALETTE.STICK);

  // Reticle and accuracy circle.
  const a = faceToInset(aim);
  if (spread !== null) r.strokeCircle(a.x, a.y, Math.max(1, spread * HUD.INSET_PX_PER_YD), PALETTE.HIGHLIGHT);
  r.rect(a.x - 3, a.y, 7, 1, PALETTE.HIGHLIGHT);
  r.rect(a.x, a.y - 3, 1, 7, PALETTE.HIGHLIGHT);

  // Where the shot will actually cross (during flight).
  if (final) {
    const f = faceToInset(final);
    r.rect(f.x - 1, f.y - 1, 3, 3, PALETTE.BALL);
  }

  drawText(ctx, type, HUD.INSET_CX, pnl.y + pnl.h + 3, PALETTE.TEXT, { align: 'center' });

  // Power meter: 100% mark, overcharge in red.
  if (power !== null) {
    const bx = pnl.x + pnl.w + 3;
    const bh = pnl.h;
    const full = bh / SHOT.MAX_CHARGE;
    r.rect(bx, pnl.y, 5, bh, PALETTE.PANEL);
    const fill = Math.min(power, 1) * full;
    r.rect(bx + 1, pnl.y + bh - fill, 3, fill, PALETTE.GOOD);
    if (power > 1) {
      const over = (power - 1) * full;
      r.rect(bx + 1, pnl.y + bh - full - over, 3, over, PALETTE.BAD);
    }
    r.rect(bx - 1, pnl.y + bh - full, 7, 1, '#ffffff');
  }
}

function pct(p: number | null): string {
  return p === null ? '--' : `${Math.round(p * 100)}%`;
}

function drawDebug(r: Renderer, m: Match, fps: number): void {
  const lines = [
    `FPS ${Math.round(fps)}`,
    `STATE ${m.state} BALL ${m.ball.state}`,
    `CATCH ${pct(m.debug.lastCatchP)} INT ${pct(m.debug.lastInterceptP)}`,
    `SAVE ${pct(m.debug.lastSaveP)} SPREAD ${m.debug.lastSpread === null ? '--' : m.debug.lastSpread.toFixed(2)}`,
    `PASS ${m.stats.catches}/${m.stats.passes} POST ${m.stats.posts} WIDE ${m.stats.wide} TO ${m.stats.turnovers}`,
    `TIME X${m.timeScale().toFixed(1)}`,
  ];
  const y0 = 100;
  r.rect(0, y0 - 2, 132, lines.length * 7 + 3, 'rgba(0,0,0,0.6)');
  lines.forEach((l, i) => drawText(r.ctx, l, 2, y0 + i * 7, PALETTE.GOOD, { shadow: null }));
}
