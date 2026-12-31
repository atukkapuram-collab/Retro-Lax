/** Faceoffs, the break between quarters and the final screen, drawn over the field. */
import { CLOCK, DISPLAY, TEAM_NAMES } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Renderer } from '../core/renderer';
import type { Faceoff } from '../match/faceoff';
import type { Match } from '../match/match';
import { drawText } from './pixelFont';
import { SCOREBOARD_H } from './scoreboard';

const W = DISPLAY.WIDTH;
const H = DISPLAY.HEIGHT;
const CX = W / 2;

export function drawGameScreen(r: Renderer, m: Match, touch: boolean): void {
  if (m.state === 'FACEOFF' && m.faceoff) drawFaceoff(r, m, m.faceoff, touch);
  else if (m.state === 'BREAK') drawBreak(r, m);
  else if (m.state === 'FINAL') drawFinal(r, m, touch);
}

function band(r: Renderer, y: number, h: number, fill: string, edge: string): void {
  r.rect(0, y, W, h, fill);
  r.rect(0, y, W, 2, edge);
  r.rect(0, y + h - 2, W, 2, edge);
}

/** Along the bottom, so the two players over the ball stay in view. */
function drawFaceoff(r: Renderer, m: Match, f: Faceoff, touch: boolean): void {
  const h = 46;
  const y = H - h;
  const ctx = r.ctx;
  if (f.phase === 'GO') {
    band(r, y, h, PALETTE.GOOD, '#ffffff');
    drawText(ctx, 'GO!', CX, y + 9, PALETTE.BOARD, { scale: 6, align: 'center', shadow: null });
    return;
  }
  if (f.phase === 'DONE') {
    const won = f.result === 'WON';
    band(r, y, h, won ? PALETTE.HOME : PALETTE.AWAY, PALETTE.HIGHLIGHT);
    const text = won ? 'YOU WON IT!' : f.result === 'EARLY' ? 'TOO EARLY!' : 'TOO SLOW!';
    drawText(ctx, text, CX, y + 8, PALETTE.TEXT, { scale: 4, align: 'center' });
    drawText(ctx, `${won ? TEAM_NAMES.HOME : TEAM_NAMES.AWAY} BALL`, CX, y + 34, PALETTE.TEXT, { align: 'center' });
    return;
  }
  band(r, y, h, PALETTE.BOARD, PALETTE.HIGHLIGHT);
  const ready = f.phase === 'READY';
  drawText(ctx, ready ? (m.overtime ? 'OVERTIME' : 'FACEOFF') : 'SET...', CX, y + 8, PALETTE.TEXT, { scale: 4, align: 'center' });
  const how = touch ? 'TAP WHEN IT SAYS GO' : 'CLICK OR SPACE WHEN IT SAYS GO';
  drawText(ctx, m.overtime && ready ? 'NEXT GOAL WINS' : how, CX, y + 34, PALETTE.HIGHLIGHT, { align: 'center' });
}

function drawBreak(r: Renderer, m: Match): void {
  const y = 62;
  const h = 64;
  r.rect(0, SCOREBOARD_H, W, H - SCOREBOARD_H, 'rgba(0,0,0,0.45)');
  band(r, y, h, PALETTE.BOARD, PALETTE.HIGHLIGHT);
  const last = m.quarter === CLOCK.QUARTERS;
  drawText(r.ctx, last ? 'TIE GAME' : m.quarter === 2 ? 'HALFTIME' : `END OF Q${m.quarter}`, CX, y + 9, PALETTE.TEXT, { scale: 4, align: 'center' });
  const { HOME: us, AWAY: them } = m.score;
  const line = last ? 'OVERTIME: NEXT GOAL WINS' : us === them ? `TIED ${us}-${them}` : us > them ? `YOU LEAD ${us}-${them}` : `YOU TRAIL ${us}-${them}`;
  drawText(r.ctx, line, CX, y + 41, PALETTE.HIGHLIGHT, { scale: 2, align: 'center' });
}

function drawFinal(r: Renderer, m: Match, touch: boolean): void {
  const ctx = r.ctx;
  const won = m.score.HOME > m.score.AWAY;
  r.rect(0, SCOREBOARD_H, W, H - SCOREBOARD_H, 'rgba(0,0,0,0.75)');
  band(r, SCOREBOARD_H + 4, 34, won ? PALETTE.HOME : PALETTE.AWAY, PALETTE.HIGHLIGHT);
  drawText(ctx, won ? 'YOU WIN!' : 'YOU LOSE', CX, SCOREBOARD_H + 11, PALETTE.TEXT, { scale: 4, align: 'center' });

  // Score by quarter.
  const cols = [...m.scoreByQuarter.map((_, i) => (i < CLOCK.QUARTERS ? `Q${i + 1}` : 'OT')), 'FINAL'];
  const step = 30;
  const x0 = CX - ((cols.length - 1) * step) / 2 + 28;
  const top = 70;
  cols.forEach((c, i) => drawText(ctx, c, x0 + i * step, top, PALETTE.NEUTRAL, { align: 'center' }));
  (['HOME', 'AWAY'] as const).forEach((team, row) => {
    const y = top + 10 + row * 14;
    drawText(ctx, TEAM_NAMES[team], x0 - 72, y, team === 'HOME' ? '#8fb0ff' : PALETTE.BAD, { scale: 2 });
    const scores = [...m.scoreByQuarter.map((q) => q[team]), m.score[team]];
    scores.forEach((n, i) =>
      drawText(ctx, String(n), x0 + i * step, y, i === scores.length - 1 ? PALETTE.HIGHLIGHT : PALETTE.TEXT, { scale: 2, align: 'center' }),
    );
  });

  // Your game in numbers.
  const s = m.stats;
  const stats: [string, number][] = [
    ['SHOTS', s.shots],
    ['SAVES', s.stops],
    ['STEALS', s.steals],
    ['ANKLES', s.ankles],
    ['FACEOFFS', s.faceoffsWon],
    ['LOST BALLS', s.turnovers],
  ];
  stats.forEach(([label, n], i) => {
    const x = 30 + i * 52;
    drawText(ctx, String(n), x, 119, PALETTE.TEXT, { scale: 3, align: 'center' });
    drawText(ctx, label, x, 138, PALETTE.NEUTRAL, { align: 'center' });
  });

  if (m.resultTimer <= 0) {
    drawText(ctx, touch ? 'TAP TO PLAY AGAIN' : 'CLICK OR SPACE TO PLAY AGAIN', CX, 158, PALETTE.HIGHLIGHT, { scale: 2, align: 'center' });
  }
}
