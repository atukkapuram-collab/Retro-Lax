/**
 * Faceoffs (PRD §2.8): line up, SET, a random wait, then GO. The faster tap wins the ball.
 * Pure: the match owns when one starts and what happens after.
 */
import { FACEOFF } from '../data/balance';
import type { Rng } from '../core/rng';

export type FaceoffResult = 'WON' | 'LOST' | 'EARLY';

export interface Faceoff {
  phase: 'READY' | 'SET' | 'GO' | 'DONE';
  /** Real seconds left in the phase. During GO, how long until Team B gets it. */
  timer: number;
  wait: number;
  cpuReaction: number;
  result: FaceoffResult | null;
}

/** Real seconds from GO until Team B reacts. A better opponent is quicker, better hands of your own slow them down. */
export function cpuReaction(rng: Rng, theirRating: number, ourRating: number): number {
  return rng.range(FACEOFF.CPU_MIN, FACEOFF.CPU_MAX) + (ourRating - theirRating) * FACEOFF.PER_RATING;
}

export function createFaceoff(rng: Rng, theirRating: number, ourRating: number): Faceoff {
  return {
    phase: 'READY',
    timer: FACEOFF.READY_TIME,
    wait: rng.range(FACEOFF.SET_MIN, FACEOFF.SET_MAX),
    cpuReaction: cpuReaction(rng, theirRating, ourRating),
    result: null,
  };
}

function finish(f: Faceoff, result: FaceoffResult): void {
  f.phase = 'DONE';
  f.timer = FACEOFF.RESULT_TIME;
  f.result = result;
}

export function tapFaceoff(f: Faceoff): void {
  if (f.phase === 'SET') finish(f, 'EARLY');
  else if (f.phase === 'GO') finish(f, 'WON');
}

/** Returns true once it's over and play should go on. */
export function stepFaceoff(f: Faceoff, realDt: number): boolean {
  f.timer -= realDt;
  if (f.timer > 0) return false;
  if (f.phase === 'READY') {
    f.phase = 'SET';
    f.timer = f.wait;
  } else if (f.phase === 'SET') {
    f.phase = 'GO';
    f.timer = f.cpuReaction;
  } else if (f.phase === 'GO') finish(f, 'LOST');
  else return true;
  return false;
}
