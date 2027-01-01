/** Scoreboard, result pops, the goal close-up while shooting, joystick, hints, pause and debug. */
import { DISPLAY, HUD, INPUT, PASS, SHOT, TEAM_NAMES } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Renderer } from '../core/renderer';
import { len, norm, scale, add, sub, type Vec } from '../core/vec';
import type { FacePoint } from '../match/entities';
import { passPull01 } from '../match/passing';
import type { CpuOutcome, Match, ShotResult } from '../match/match';
import { drawGoalieView, drawSavePad } from './goalieView';
import { faceToInset, INSET_FRAME_H, INSET_FRAME_W, INSET_PANEL, INSET_TOP } from './inset';
import { drawGameScreen } from './gameScreens';
import { drawText, textWidth } from './pixelFont';
import { drawScoreboard, SCOREBOARD_H } from './scoreboard';

export interface HudOptions {
  fps: number;
  time: number;
  debug: boolean;
  paused: boolean;
  joystick: { origin: Vec; cur: Vec } | null;
  /** The slide aiming a pass, while there is one. */
  passSlide: { start: Vec; cur: Vec } | null;
  hints: string[] | null;
  /** Playing by touch rather than mouse: picks the wording of prompts. */
  /** The thumb moving the goalie's stick. */
  saveThumb: Vec | null;
  touch: boolean;
  /** Set while in range: shows the see-through goal to shoot at. */
  shootPrompt: string | null;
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

  // Team B's shots are seen through your goalie's eyes instead of in the close-up.
  const against = m.saving || !!m.shotResult?.against;
  if (against) drawGoalieView(r, m, m.ball.shot, m.shotResult, o.time, !o.touch);
  if (m.stickTarget && o.saveThumb) drawSavePad(r, o.saveThumb, m.stickTarget);

  drawScoreboard(r, m);

  // Goal view: see-through when in range, solid while aiming, in flight and for the result.
  const pv = m.shotPreview();
  const flight = m.ball.shot;
  const result = m.shotResult;
  if (against) {
    // Already drawn.
  } else if (pv) drawInset(r, pv.goalieFace, pv.aim, pv.spread, pv.power, pv.type);
  else if (flight) {
    drawInset(r, flight.goalieFace, flight.aim, null, null, flight.type);
    drawIncomingBall(r, flight.final, flight.elapsed / flight.path.duration);
  } else if (result) drawShotResult(r, result, o.time);
  else if (o.shootPrompt) drawGoalGhost(r, o.shootPrompt);

  if (m.cpu) drawCpuAttack(r, m, o.touch);
  drawGameScreen(r, m, o.touch);

  if (m.throwingOut && !m.aim) drawText(ctx, o.touch ? 'SLIDE BACK TO THROW' : 'DRAG BACK TO THROW', 8, SCOREBOARD_H + 7, PALETTE.HIGHLIGHT, { scale: 2 });

  // Joystick.
  if (o.joystick && !against) {
    r.strokeCircle(o.joystick.origin.x, o.joystick.origin.y, INPUT.JOYSTICK_RADIUS_PX, PALETTE.JOYSTICK);
    r.fillCircle(o.joystick.cur.x, o.joystick.cur.y, 5, PALETTE.JOYSTICK);
  }

  if (o.passSlide) drawPassSlide(r, o.passSlide);

  // Result and event pops.
  let smallRow = 0;
  for (const p of m.pops) {
    if (p.big && result) continue; // the result banner says it
    if (m.saving || (m.flipped && result)) continue; // keep the goal view clear
    const k = p.ttl / p.life;
    const rise = (1 - k) * 8;
    if (p.big) drawText(ctx, p.text, W / 2, 66 - rise, p.color, { scale: 3, align: 'center' });
    else drawText(ctx, p.text, W / 2, 92 + smallRow++ * 8 - rise, p.color, { align: 'center' });
  }

  // Hints.
  // Top left under the scoreboard, clear of the teammates and the thumbs. Hidden while the goal view is up.
  if (o.hints && !m.throwingOut && !pv && !flight && !result && !o.shootPrompt && !m.tapsThrough) {
    const y0 = SCOREBOARD_H + 3;
    const boxW = Math.max(...o.hints.map((h) => textWidth(h))) + 8;
    const x0 = m.flipped ? W - boxW : 0; // the far side from the goal being attacked
    r.rect(x0, y0 - 3, boxW, o.hints.length * 8 + 4, 'rgba(0,0,0,0.45)');
    o.hints.forEach((h, i) => drawText(ctx, h, x0 + 4, y0 + i * 8, PALETTE.TEXT));
  }

  if (o.debug) drawDebug(r, m, o.fps);

  if (o.paused) {
    r.rect(0, 0, W, H, 'rgba(0,0,0,0.6)');
    drawText(ctx, 'PAUSED', W / 2, 62, PALETTE.TEXT, { scale: 3, align: 'center' });
    drawText(ctx, 'TAP, ESC OR P TO RESUME', W / 2, 87, PALETTE.TEXT, { align: 'center' });
    drawText(ctx, 'R = NEW GAME   ` = DEBUG', W / 2, 99, PALETTE.NEUTRAL, { align: 'center' });
    const b = INPUT.DEFENSE_TOGGLE;
    r.rect(b.x, b.y, b.w, b.h, PALETTE.BOARD);
    r.strokeRect(b.x, b.y, b.w, b.h, PALETTE.HIGHLIGHT);
    drawText(ctx, `DEFENSE: ${m.playDefense ? 'PLAY IT' : 'QUICK TEXT'}`, W / 2, b.y + 4, PALETTE.TEXT, { scale: 2, align: 'center' });
    drawText(ctx, o.touch ? 'TAP HERE TO SWITCH' : 'CLICK HERE OR T TO SWITCH', W / 2, b.y + 18, PALETTE.HIGHLIGHT, { align: 'center' });
  }
}

/** Slingshot under the thumb: a band from where the slide began, plus how hard the throw is. */
function drawPassSlide(r: Renderer, s: { start: Vec; cur: Vec }): void {
  const d = sub(s.cur, s.start);
  const power = passPull01(d);
  const ready = len(d) >= PASS.MIN_PULL_PX;
  const end = add(s.start, scale(norm(d), Math.min(len(d), PASS.MAX_PULL_PX)));
  const color = !ready ? PALETTE.JOYSTICK : power >= 1 ? PALETTE.BAD : power > 0.6 ? PALETTE.WARN : PALETTE.GOOD;
  r.strokeCircle(s.start.x, s.start.y, 5, PALETTE.JOYSTICK);
  r.line(s.start.x, s.start.y, end.x, end.y, color);
  r.fillCircle(end.x, end.y, 4, color);
  if (!ready) return;
  // On the far side of the start point from the thumb.
  const x = Math.min(W - 14, Math.max(14, s.start.x));
  const y = Math.min(H - 8, Math.max(SCOREBOARD_H + 3, s.start.y + (d.y < 0 ? 9 : -14)));
  drawText(r.ctx, `${Math.round(power * 100)}%`, x, y, color, { align: 'center' });
}

const CPU_RESULT: Record<CpuOutcome, { text: string; good: boolean }> = {
  GOAL: { text: `${TEAM_NAMES.AWAY} SCORES!`, good: false },
  SAVE: { text: 'WE SAVED IT!', good: true },
  MISS: { text: 'THEY MISSED!', good: true },
  TURNOVER: { text: 'WE STOLE IT!', good: true },
};

/** Team B's simulated possession: a dimmed field, one action at a time, then how it ended. */
function drawCpuAttack(r: Renderer, m: Match, touch: boolean): void {
  const a = m.cpu;
  if (!a) return;
  const y = 66;
  const h = 56;
  r.rect(0, SCOREBOARD_H, W, H - SCOREBOARD_H, 'rgba(0,0,0,0.45)');
  if (m.state === 'CPU_RESULT') {
    const res = CPU_RESULT[a.outcome];
    r.rect(0, y, W, h, res.good ? PALETTE.HOME : PALETTE.AWAY);
    r.rect(0, y, W, 2, PALETTE.HIGHLIGHT);
    r.rect(0, y + h - 2, W, 2, PALETTE.HIGHLIGHT);
    drawText(r.ctx, res.text, W / 2, y + 18, PALETTE.TEXT, { scale: 4, align: 'center' });
    return;
  }
  r.rect(0, y, W, h, PALETTE.BOARD);
  r.rect(0, y, W, 2, PALETTE.AWAY);
  r.rect(0, y + h - 2, W, 2, PALETTE.AWAY);
  // The last action stays above the current one, so tapping fast still tells the story.
  drawText(r.ctx, a.index > 0 ? a.steps[a.index - 1] : `${TEAM_NAMES.AWAY} BALL`, W / 2, y + 9, PALETTE.NEUTRAL, { align: 'center' });
  drawText(r.ctx, a.steps[a.index], W / 2, y + 22, PALETTE.TEXT, { scale: 2, align: 'center' });
  drawText(r.ctx, touch ? 'TAP FOR NEXT >' : 'CLICK OR SPACE FOR NEXT >', W / 2, y + 43, PALETTE.HIGHLIGHT, { align: 'center' });
}

/** Faint goal over the field: shows you're in range without hiding the play. */
function drawGoalGhost(r: Renderer, prompt: string): void {
  const left = HUD.INSET_CX - INSET_FRAME_W / 2;
  const c = PALETTE.GOAL_GHOST;
  r.rect(left - 3, INSET_TOP - 3, 3, INSET_FRAME_H + 3, c);
  r.rect(left + INSET_FRAME_W, INSET_TOP - 3, 3, INSET_FRAME_H + 3, c);
  r.rect(left, INSET_TOP - 3, INSET_FRAME_W, 3, c);
  // Tucked under the crossbar, where players rarely are.
  drawText(r.ctx, prompt, HUD.INSET_CX, INSET_TOP + 4, PALETTE.HIGHLIGHT, { align: 'center' });
}

/** The ball flying at the goal view: starts big and low, shrinks into its spot. */
function drawIncomingBall(r: Renderer, final: FacePoint, t: number): void {
  const k = Math.min(1, Math.max(0, t));
  const end = ballSpot(final);
  const x = HUD.INSET_CX + (end.x - HUD.INSET_CX) * k;
  const y = HUD.INSET_BOTTOM + (end.y - HUD.INSET_BOTTOM) * k;
  drawInsetBall(r, x, y, Math.round(10 - 5 * k));
}

/** Ball position in the goal view. Wide shots are kept on the panel's edge so you see the side they missed. */
function ballSpot(f: FacePoint): Vec {
  const p = faceToInset(f);
  const b = INSET_PANEL;
  return { x: Math.min(b.x + b.w - 5, Math.max(b.x + 5, p.x)), y: Math.min(b.y + b.h - 5, Math.max(b.y + 5, p.y)) };
}

function drawInsetBall(r: Renderer, x: number, y: number, radius: number): void {
  r.fillCircle(x, y, radius + 1, '#000000');
  r.fillCircle(x, y, radius, PALETTE.BALL);
}

/** How the shot ended: the ball where it finished, plus a full-width banner. */
function drawShotResult(r: Renderer, s: ShotResult, time: number): void {
  drawInset(r, s.goalieFace, null, null, null, null);
  const p = INSET_PANEL;
  const goal = s.kind === 'GOAL';
  const color = goal ? PALETTE.HIGHLIGHT : s.kind === 'SAVE' ? PALETTE.BAD : PALETTE.NEUTRAL;
  const spot = ballSpot(s.final);
  if (goal) {
    // Rings spreading through the net from where the ball went in.
    const k = (time * 1.5) % 1;
    r.strokeCircle(spot.x, spot.y, 8 + k * 10, color);
    r.strokeCircle(spot.x, spot.y, 7 + k * 5, color);
  }
  drawInsetBall(r, spot.x, spot.y, 5);
  for (let i = 0; i < 3; i++) r.strokeRect(p.x - i, p.y - i, p.w + i * 2, p.h + i * 2, color);
  const h = 34;
  const y = H - h;
  r.rect(0, y, W, h, goal ? PALETTE.HOME : PALETTE.BOARD);
  r.rect(0, y, W, 2, color);
  drawText(r.ctx, s.kind === 'SAVE' ? 'SAVED' : `${s.kind}!`, W / 2, y + 4, color, { scale: 5, align: 'center' });
}

function drawInset(
  r: Renderer,
  goalieFace: FacePoint,
  aim: FacePoint | null,
  spread: number | null,
  power: number | null,
  type: string | null,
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
  const k = HUD.INSET_PX_PER_YD / 26; // the goalie was drawn for a 26 px/yd view
  const bodyW = Math.round(12 * k);
  const bodyTop = faceToInset({ u: 0, h: 0.8 }).y;
  const gx = faceToInset({ u: goalieFace.u * 0.6, h: 0 }).x; // body lags the stick a little
  r.rect(gx - bodyW / 2, bodyTop, bodyW, HUD.INSET_BOTTOM - bodyTop, 'rgba(243,154,30,0.75)');
  r.fillCircle(gx, bodyTop - 4 * k, 4 * k, 'rgba(243,154,30,0.9)');
  r.line(gx, bodyTop + 6 * k, gp.x, gp.y, PALETTE.STICK);
  const head = Math.round(7 * k);
  for (let i = 0; i < 2; i++) r.strokeRect(gp.x - head / 2 + i, gp.y - head / 2 + i, head - i * 2, head - i * 2, PALETTE.STICK);

  // Reticle and accuracy circle.
  if (aim) {
    const a = faceToInset(aim);
    if (spread !== null) r.strokeCircle(a.x, a.y, Math.max(1, spread * HUD.INSET_PX_PER_YD), PALETTE.HIGHLIGHT);
    r.rect(a.x - 6, a.y - 1, 13, 2, PALETTE.HIGHLIGHT);
    r.rect(a.x - 1, a.y - 6, 2, 13, PALETTE.HIGHLIGHT);
  }

  if (type) drawText(ctx, type, HUD.INSET_CX, pnl.y + pnl.h + 3, PALETTE.TEXT, { align: 'center' });

  // Power meter: 100% mark, overcharge in red.
  if (power !== null) {
    const bx = pnl.x + pnl.w + 3;
    const bh = pnl.h;
    const full = bh / SHOT.MAX_CHARGE;
    r.rect(bx, pnl.y, 10, bh, PALETTE.PANEL);
    const fill = Math.min(power, 1) * full;
    r.rect(bx + 1, pnl.y + bh - fill, 8, fill, PALETTE.GOOD);
    if (power > 1) {
      const over = (power - 1) * full;
      r.rect(bx + 1, pnl.y + bh - full - over, 8, over, PALETTE.BAD);
    }
    r.rect(bx - 1, pnl.y + bh - full, 12, 1, '#ffffff');
    drawText(ctx, `${Math.round(power * 100)}%`, bx + 5, pnl.y + bh + 3, power > 1 ? PALETTE.BAD : PALETTE.TEXT, { align: 'center' });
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
    `SHOTS ${m.stats.shots} SAVES ${m.stats.saves}`,
    `TIME X${m.timeScale().toFixed(1)}`,
  ];
  const y0 = 120;
  r.rect(0, y0 - 2, 132, lines.length * 7 + 3, 'rgba(0,0,0,0.6)');
  lines.forEach((l, i) => drawText(r.ctx, l, 2, y0 + i * 7, PALETTE.GOOD, { shadow: null }));
}
