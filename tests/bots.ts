/** Simulated players of different skill, for checking how hard the defense is. */
import { Rng } from '../src/core/rng';
import { add, dist, norm, scale, sub, type Vec } from '../src/core/vec';
import { distToGoal } from '../src/match/field';
import { Match } from '../src/match/match';
import { pullTo } from './helpers';

export interface Skill {
  /** Chance to notice a poke coming, and how long it takes to tap (real seconds). */
  seesPoke: number;
  reaction: number;
  /** Dodges at random this often per second. */
  randomDodge: number;
  shootFrom: number;
  /** Aims at a corner rather than anywhere on the frame. */
  corners: number;
  /** Passes this often per second when a teammate is open. */
  passing: number;
  passError: number;
  /** Hits the open teammate this often when a slide comes. */
  dumps?: number;
  /** Runs around the defender instead of at the goal. */
  weave: number;
}

export const NEWCOMER: Skill = { seesPoke: 0.35, reaction: 0.4, randomDodge: 0.1, shootFrom: 12, corners: 0.25, passing: 0.2, passError: 3, weave: 0.3 };
export const REGULAR: Skill = { seesPoke: 0.75, reaction: 0.3, randomDodge: 0, shootFrom: 10, corners: 0.8, passing: 0.3, passError: 1, weave: 0.7 };
export const RUSHER: Skill = { seesPoke: 0, reaction: 1, randomDodge: 0, shootFrom: 11, corners: 0.25, passing: 0, passError: 0, weave: 0 };
export const SPAMMER: Skill = { ...RUSHER, randomDodge: 30 };

export interface Tally {
  goals: number;
  strips: number;
  ankles: number;
  picks: number;
  clock: number;
  saves: number;
  shots: number;
  blocks: number;
}

/** Decides what a simulated player does each frame of live play. */
function createBot(k: Skill, rng: Rng): (m: Match) => void {
  let tapIn = -1;
  let seen: unknown = null;
  let shotLeft = 0;
  let slides = 0;
  let side = rng.chance(0.5) ? 1 : -1;
  return (m) => {
    const c = m.carrier;
    if (c?.team === 'HOME') {
      const toGoal = norm(sub({ x: 30, y: 15 }, c.pos));
      if (rng.chance(0.7 / 60)) side = -side;
      const across: Vec = { x: -toGoal.y * side * k.weave, y: toGoal.x * side * k.weave };
      m.moveIntent = norm(add(toGoal, across));
      const poke = m.defenders().find((d) => d.poke?.phase === 'WINDUP')?.poke ?? null;
      if (poke && !seen && rng.chance(k.seesPoke)) tapIn = Math.max(0.15, k.reaction + rng.range(-0.1, 0.1));
      seen = poke;
      if (tapIn >= 0 && (tapIn -= 1 / 60) < 0) {
        m.moveIntent = norm(add(toGoal, { x: -toGoal.y * side * 1.5, y: toGoal.x * side * 1.5 }));
        m.dodge();
      } else if (rng.chance(k.randomDodge / 60)) m.dodge();
      if (m.aim?.kind === 'SHOT') {
        if ((shotLeft -= 1 / 60) <= 0) m.releaseShot();
      } else if (!(k.dumps && m.stats.slides > slides) && distToGoal(c.pos) < k.shootFrom && m.beginShotAim()) {
        // The quarter second of holding still before the shot starts counts too.
        shotLeft = 0.25 + rng.range(0.3, 0.8);
        if (rng.chance(k.corners)) m.setShotAim(rng.chance(0.5) ? 0.75 : -0.75, 0.82);
        else m.setShotAim(rng.range(-0.9, 0.9), rng.range(0.1, 0.9));
      } else if (m.stats.slides > slides) {
        // Help just came: the man it left is calling for the ball.
        slides = m.stats.slides;
        const open = m.teammatesOf(c).find((t) => t.id === m.leftOpenId);
        if (open && rng.chance(k.dumps ?? 0) && m.beginPassAim()) {
          m.setPassPull(pullTo(c.pos, add(open.pos, add(scale(open.vel, 0.4), rng.pointInCircle(k.passError)))));
          m.releasePass();
        }
      } else if (rng.chance(k.passing / 60)) {
        const open = m.teammatesOf(c).filter((t) => m.defenders().every((d) => dist(d.pos, t.pos) > 2.2));
        if (open.length && m.beginPassAim()) {
          m.setPassPull(pullTo(c.pos, add(rng.pick(open).pos, rng.pointInCircle(k.passError))));
          m.releasePass();
        }
      }
    } else m.moveIntent = { x: 0, y: 0 };
  };
}

export function playPossession(seed: number, k: Skill): Match {
  const m = new Match(seed);
  const bot = createBot(k, new Rng(seed * 7919 + 1));
  for (let i = 0; i < 60 * 60 && m.state === 'LIVE'; i++) {
    bot(m);
    m.step(m.timeScale() / 60, 1 / 60);
  }
  return m;
}

/** A whole game. `tapEvery` = real seconds between taps through Team B's turn (Infinity = just watch). */
export function playGame(seed: number, k: Skill, tapEvery = Infinity): { m: Match; minutes: number } {
  const m = new Match(seed);
  const rng = new Rng(seed * 7919 + 1);
  const bot = createBot(k, rng);
  m.newGame();
  let sinceGo = 0;
  let sinceTap = 0;
  let frames = 0;
  while (m.state !== 'FINAL' && frames < 60 * 60 * 30) {
    frames++;
    if (m.state === 'LIVE') bot(m);
    sinceGo = m.faceoff?.phase === 'GO' ? sinceGo + 1 / 60 : 0;
    if (sinceGo >= k.reaction) m.tapThrough();
    sinceTap = m.cpu ? sinceTap + 1 / 60 : 0;
    if (sinceTap >= tapEvery) {
      sinceTap = 0;
      m.tapThrough();
    }
    m.step(m.timeScale() / 60, 1 / 60);
  }
  return { m, minutes: frames / 3600 };
}

export function play(k: Skill, n: number): Tally {
  const t: Tally = { goals: 0, strips: 0, ankles: 0, picks: 0, clock: 0, saves: 0, shots: 0, blocks: 0 };
  for (let s = 1; s <= n; s++) {
    const m = playPossession(s, k);
    t.goals += m.stats.goals / n;
    t.shots += m.stats.shots / n;
    t.blocks += m.stats.blocks / n;
    t.saves += m.stats.saves / n;
    t.strips += m.stats.strips / n;
    t.ankles += m.stats.ankles / n;
    if (m.lastResult === 'PICKED OFF') t.picks += 1 / n;
    if (m.lastResult === 'SHOT CLOCK') t.clock += 1 / n;
  }
  return t;
}
