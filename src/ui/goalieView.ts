/**
 * Team B's shots, seen through your goalie's eyes: you stand on the goal line looking out at the shooter.
 * The goal face is stored from the shooter's side, so left and right flip here (controls.ts flips the drag to match).
 */
import { DISPLAY, FIELD, GOALIE_VIEW as GV, STOP } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Renderer } from '../core/renderer';
import { clamp, lerp, type Vec } from '../core/vec';
import type { FacePoint, Player, ShotFlight } from '../match/entities';
import { GOAL_CENTER, GOAL_HALF_WIDTH, GOAL_LINE_Y } from '../match/field';
import type { Match, ShotResult } from '../match/match';
import { shotPathPoint } from '../match/shooting';
import { drawText } from './pixelFont';
import { SCOREBOARD_H } from './scoreboard';

const W = DISPLAY.WIDTH;
const H = DISPLAY.HEIGHT;
const HORIZON = GV.GROUND_Y - GV.EYE_Z * GV.PX_PER_YD_Y;
const LEFT = W / 2 - GOAL_HALF_WIDTH * GV.PX_PER_YD_X;
const RIGHT = W / 2 + GOAL_HALF_WIDTH * GV.PX_PER_YD_X;
const BAR_Y = GV.GROUND_Y - FIELD.GOAL_HEIGHT * GV.PX_PER_YD_Y;

/** A goal-face point → canvas px. */
export function faceToView(f: FacePoint): Vec {
  return { x: W / 2 - f.u * GOAL_HALF_WIDTH * GV.PX_PER_YD_X, y: GV.GROUND_Y - f.h * FIELD.GOAL_HEIGHT * GV.PX_PER_YD_Y };
}

/** How big things look `yd` in front of the goal line, where 1 = right at it. */
const shrink = (yd: number): number => GV.EYE_BACK / (GV.EYE_BACK + Math.max(0, yd));

/** A spot on the field → canvas px. */
function project(x: number, y: number, z: number): Vec & { k: number } {
  const k = shrink(y - GOAL_LINE_Y);
  return { x: W / 2 - (x - GOAL_CENTER.x) * GV.PX_PER_YD_X * k, y: HORIZON + (GV.EYE_Z - z) * GV.PX_PER_YD_Y * k, k };
}

export function drawGoalieView(r: Renderer, m: Match, shot: ShotFlight | null, result: ShotResult | null, time: number): void {
  drawBackdrop(r);
  const field = m.players.filter((p) => p.role !== 'GOALIE' && p.pos.y > GOAL_LINE_Y + 1).sort((a, b) => b.pos.y - a.pos.y);
  for (const p of field) drawRunner(r, p, p.id === shot?.shooterId);
  drawFrame(r);

  if (shot) {
    if (!shot.stick) drawText(r.ctx, 'HOLD AND DRAG', W / 2, BAR_Y + 7, PALETTE.HIGHLIGHT, { scale: 2, align: 'center' });
    drawIncoming(r, shot);
    if (shot.stick) {
      // Where your thumb has sent it; the stick catches up as fast as it can.
      const to = faceToView(shot.stick);
      const hw = STOP.NET_HALF_W * GV.PX_PER_YD_X;
      const hh = STOP.NET_HALF_H * GV.PX_PER_YD_Y;
      r.strokeRect(to.x - hw, to.y - hh, hw * 2, hh * 2, PALETTE.JOYSTICK);
    }
    drawStick(r, shot.goalieFace);
  } else if (result) drawResult(r, result, time);
}

function drawBackdrop(r: Renderer): void {
  r.rect(0, SCOREBOARD_H, W, HORIZON - SCOREBOARD_H, PALETTE.SKY);
  // Crowd.
  for (let x = 0; x < W; x += 3) {
    for (let row = 0; row < 4; row++) {
      r.rect(x, HORIZON - 17 + row * 4, 2, 2, PALETTE.CROWD[(x * 7 + row * 5 + Math.floor(x / 9)) % PALETTE.CROWD.length]);
    }
  }
  r.rect(0, HORIZON - 2, W, 2, PALETTE.OUT);
  // Mowed stripes every 5 yd, like the field from above.
  r.rect(0, HORIZON, W, H - HORIZON, PALETTE.TURF_A);
  for (let yd = 5; yd < 90; yd += 10) {
    const near = project(0, GOAL_LINE_Y + yd, 0).y;
    const far = project(0, GOAL_LINE_Y + yd + 5, 0).y;
    r.rect(0, far, W, Math.max(1, near - far), PALETTE.TURF_B);
  }
  // Crease.
  let last: Vec | null = null;
  for (let i = 0; i <= 20; i++) {
    const a = (Math.PI * i) / 20;
    const p = project(GOAL_CENTER.x + Math.cos(a) * FIELD.CREASE_RADIUS, GOAL_LINE_Y + Math.sin(a) * FIELD.CREASE_RADIUS, 0);
    if (last) r.line(last.x, last.y, p.x, p.y, PALETTE.LINE);
    last = p;
  }
}

/** A field player standing up, about 2 yd tall. */
function drawRunner(r: Renderer, p: Player, shooting: boolean): void {
  const at = project(p.pos.x, p.pos.y, 0);
  const k = at.k * GV.PX_PER_YD_Y * 1.15;
  const part = (x0: number, z0: number, x1: number, z1: number, color: string): void =>
    r.rect(at.x + x0 * k, at.y - z1 * k, Math.max(1, (x1 - x0) * k), Math.max(1, (z1 - z0) * k), color);
  r.rect(at.x - 0.5 * k, at.y - 0.04 * k, k, Math.max(1, 0.12 * k), PALETTE.SHADOW);
  part(-0.26, 0, -0.06, 0.75, PALETTE.BOARD);
  part(0.06, 0, 0.26, 0.75, PALETTE.BOARD);
  part(-0.36, 0.7, 0.36, 1.4, p.team === 'HOME' ? PALETTE.HOME : PALETTE.AWAY);
  part(-0.2, 1.42, 0.2, 1.85, '#ffffff');
  part(-0.14, 1.5, 0.14, 1.66, PALETTE.BOARD);
  const head = shooting ? { x: 0.9, z: 2.05 } : { x: 0.75, z: 1.45 };
  r.line(at.x + 0.2 * k, at.y - 1.05 * k, at.x + head.x * k, at.y - head.z * k, PALETTE.STICK);
  r.rect(at.x + head.x * k - 2, at.y - head.z * k - 2, 4, 4, PALETTE.STICK);
}

function drawFrame(r: Renderer): void {
  for (let x = LEFT - 10; x > 0; x -= 6) r.rect(x, SCOREBOARD_H, 1, H, PALETTE.NET_FAINT);
  for (let x = RIGHT + 10; x < W; x += 6) r.rect(x, SCOREBOARD_H, 1, H, PALETTE.NET_FAINT);
  r.rect(LEFT - 5, BAR_Y - 5, 5, H, '#ffffff');
  r.rect(RIGHT, BAR_Y - 5, 5, H, '#ffffff');
  r.rect(LEFT - 5, BAR_Y - 5, RIGHT - LEFT + 10, 5, '#ffffff');
}

function ballAt(r: Renderer, p: Vec, radius: number): void {
  r.fillCircle(p.x, p.y, radius + 1, '#000000');
  r.fillCircle(p.x, p.y, radius, PALETTE.BALL);
}

/** Kept on screen, so you can see which side a wide shot missed on. */
function keepInView(p: Vec): Vec {
  return { x: clamp(p.x, 8, W - 8), y: clamp(p.y, SCOREBOARD_H + 8, H - 8) };
}

function drawIncoming(r: Renderer, s: ShotFlight): void {
  const t = clamp(s.elapsed / s.path.duration, 0, 1);
  const from = project(s.path.start.x, s.path.start.y, s.path.start.z);
  const to = faceToView(s.final);
  const spot = (at: number): { p: Vec; radius: number } => {
    const w = shotPathPoint(s.path, at);
    const real = project(w.x, w.y, w.z);
    // True perspective hides which way it's going until the last moment, so it's blended with a straight line.
    const p = { x: lerp(real.x, lerp(from.x, to.x, at), GV.READABLE), y: lerp(real.y, lerp(from.y, to.y, at), GV.READABLE) };
    return { p, radius: Math.max(2, GV.BALL_PX * lerp(real.k, at, GV.READABLE)) };
  };
  for (let i = 4; i >= 1; i--) {
    const back = spot(Math.max(0, t - i * 0.05));
    r.fillCircle(back.p.x, back.p.y, back.radius * 0.6, `rgba(255,246,200,${0.5 - i * 0.1})`);
  }
  const b = spot(t);
  ballAt(r, b.p, b.radius);
}

/** Shaft, gloves and the net you save with. Its size on screen is the area that saves. */
function drawStick(r: Renderer, face: FacePoint): void {
  const ctx = r.ctx;
  const p = faceToView(face);
  const hw = STOP.NET_HALF_W * GV.PX_PER_YD_X;
  const hh = STOP.NET_HALF_H * GV.PX_PER_YD_Y;
  const butt = { x: W / 2 + (p.x - W / 2) * 0.45 + 12, y: H + 14 };
  const throat = { x: p.x, y: p.y + hh };
  ctx.strokeStyle = PALETTE.STICK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(butt.x, butt.y);
  ctx.lineTo(throat.x, throat.y);
  ctx.stroke();
  for (const t of [0.25, 0.65]) {
    const x = lerp(butt.x, throat.x, t);
    const y = lerp(butt.y, throat.y, t);
    r.rect(x - 10, y - 8, 20, 15, PALETTE.BOARD);
    r.rect(x - 9, y - 7, 18, 13, PALETTE.GOALIE);
  }
  for (let x = -hw + 6; x < hw - 2; x += 6) r.rect(p.x + x, p.y - hh, 1, hh * 2, PALETTE.NET);
  for (let y = -hh + 6; y < hh - 2; y += 6) r.rect(p.x - hw, p.y + y, hw * 2, 1, PALETTE.NET);
  for (let i = 0; i < 3; i++) r.strokeRect(p.x - hw + i, p.y - hh + i, hw * 2 - i * 2, hh * 2 - i * 2, '#ffffff');
}

function drawResult(r: Renderer, s: ShotResult, time: number): void {
  const spot = keepInView(faceToView(s.final));
  const color = s.kind === 'GOAL' ? PALETTE.HIGHLIGHT : s.kind === 'SAVE' ? PALETTE.GOOD : PALETTE.NEUTRAL;
  ballAt(r, spot, GV.BALL_PX);
  drawStick(r, s.goalieFace);
  if (s.kind === 'GOAL') {
    const k = (time * 1.5) % 1;
    r.strokeCircle(spot.x, spot.y, GV.BALL_PX + 3 + k * 12, color);
    r.strokeCircle(spot.x, spot.y, GV.BALL_PX + 2 + k * 6, color);
  }
  // The banner goes wherever the ball isn't.
  const h = 34;
  const y = spot.y > (SCOREBOARD_H + H) / 2 ? SCOREBOARD_H : H - h;
  r.rect(0, y, W, h, s.kind === 'GOAL' ? PALETTE.AWAY : PALETTE.BOARD);
  r.rect(0, y === SCOREBOARD_H ? y + h - 2 : y, W, 2, color);
  const text = s.kind === 'SAVE' ? 'YOU SAVED IT!' : s.kind === 'GOAL' ? 'THEY SCORE' : 'WIDE!';
  drawText(r.ctx, text, W / 2, y + 5, color, { scale: 5, align: 'center' });
}
