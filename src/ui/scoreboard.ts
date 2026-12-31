/**
 * Face-off style scoreboard: two slanted team banners with big scores, the quarter and game
 * clock between them, and pause in the right corner.
 * It must stay above the goal close-up, which starts at INSET_PANEL.y.
 */
import { DISPLAY, INPUT, TEAM_NAMES } from '../data/balance';
import { PALETTE } from '../data/palette';
import type { Renderer } from '../core/renderer';
import type { Match } from '../match/match';
import { drawText } from './pixelFont';

export const SCOREBOARD_H = 24;

const CX = DISPLAY.WIDTH / 2;
/** Half the width of the clock section at the top; it widens by 1 px every SLANT rows. */
const CLOCK_HALF_W = 32;
const SLANT = 2;
const EDGE_H = 2;

/** Game-clock seconds → "M:SS", rounded up so 0:00 only shows when time is really out. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function drawScoreboard(r: Renderer, m: Match): void {
  const ctx = r.ctx;
  const pb = INPUT.PAUSE_BUTTON;
  r.rect(0, 0, DISPLAY.WIDTH, SCOREBOARD_H, PALETTE.BOARD);

  for (let y = 0; y < SCOREBOARD_H; y++) {
    const half = CLOCK_HALF_W + Math.floor(y / SLANT);
    const edge = y >= SCOREBOARD_H - EDGE_H;
    r.rect(0, y, CX - half, 1, edge ? PALETTE.HOME_DARK : PALETTE.HOME);
    r.rect(CX + half, y, pb.x - 1 - (CX + half), 1, edge ? PALETTE.AWAY_DARK : PALETTE.AWAY);
  }

  drawText(ctx, TEAM_NAMES.HOME, 12, 7, PALETTE.TEXT, { scale: 2 });
  drawText(ctx, String(m.score.HOME), 98, 4, PALETTE.TEXT, { scale: 3, align: 'center' });
  drawText(ctx, String(m.score.AWAY), 222, 4, PALETTE.TEXT, { scale: 3, align: 'center' });
  drawText(ctx, TEAM_NAMES.AWAY, 246, 7, PALETTE.TEXT, { scale: 2 });

  // Ball marker: who has possession.
  r.rect(m.possession === 'HOME' ? 4 : 238, 10, 4, 4, PALETTE.BALL);

  drawText(ctx, `Q${m.quarter}`, CX, 2, PALETTE.HIGHLIGHT, { align: 'center' });
  drawText(ctx, formatClock(m.clock), CX, 10, PALETTE.TEXT, { scale: 2, align: 'center' });

  r.rect(pb.x, pb.y, pb.w, pb.h, PALETTE.BOARD_CELL);
  r.rect(pb.x + 7, pb.y + 7, 3, 10, PALETTE.TEXT);
  r.rect(pb.x + 13, pb.y + 7, 3, 10, PALETTE.TEXT);
}
