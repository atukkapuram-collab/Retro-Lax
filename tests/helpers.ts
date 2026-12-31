import { PASS } from '../src/data/balance';
import { scale, sub, type Vec } from '../src/core/vec';
import { createPlayers, type Player, type Ratings } from '../src/match/entities';

export const RATINGS: Ratings = { speed: 7, stickSkill: 7, shotPower: 7, accuracy: 7, defense: 6, goaltending: 7, faceoff: 3, stamina: 7 };

export function makePlayer(over: Partial<Ratings> = {}, x = 30, y = 40): Player {
  return createPlayers([{ id: 'T', name: 'TEST', team: 'HOME', role: 'ATT', x, y, hasBall: true, ratings: { ...RATINGS, ...over } }], () => 0)[0];
}

/** The pull that throws from one spot to another. */
export function pullTo(from: Vec, to: Vec): Vec {
  return scale(sub(from, to), PASS.MAX_PULL_PX / PASS.MAX_THROW_YD);
}
