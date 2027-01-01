/** Simulated players of different skill, for checking how hard the defense is. */
import { Rng } from '../src/core/rng';
import { add, dist, norm, scale, sub, type Vec } from '../src/core/vec';
import { STOP } from '../src/data/balance';
import { landingRing } from '../src/match/ai/goalie';
import { containTarget } from '../src/match/ai/checks';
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

/** How a simulated player defends. */
export interface Stopper {
  /** Steers themself, this far behind the play (real seconds). Null = thumb off the stick. */
  lag: number | null;
  /** Chance to answer a dodge or shot tell, and how fast. */
  reads: number;
  reaction: number;
  /** Pokes for no reason this often per second. */
  spam: number;
  /** Holds the body check whenever close. */
  leans: boolean;
  /** Body checks for no reason this often per second while close, and the share of answers that are body checks. */
  hits?: number;
  hitShare?: number;
  /** How many real seconds behind the landing ring they are, and how unsteady their thumb is (yards). Null = no save attempt. */
  save: number | null;
  saveError: number;
}
export const STOP_IDLE: Stopper = { lag: null, reads: 0, reaction: 1, spam: 0, leans: false, save: null, saveError: 0 };
export const STOP_NEW: Stopper = { lag: 0.4, reads: 0.25, reaction: 0.3, spam: 0.5, leans: false, save: 0.6, saveError: 0.5 };
export const STOP_REGULAR: Stopper = { lag: 0.25, reads: 0.6, reaction: 0.24, spam: 0.1, leans: false, save: 0.45, saveError: 0.35 };
export const STOP_SHARP: Stopper = { lag: 0.18, reads: 0.85, reaction: 0.2, spam: 0, leans: false, save: 0.35, saveError: 0.2 };
export const STOP_SPAMMER: Stopper = { ...STOP_NEW, spam: 30, reads: 0 };
export const STOP_HITTER: Stopper = { ...STOP_NEW, reads: 0, spam: 0, hits: 30 };
export const STOP_TIMED_HITTER: Stopper = { ...STOP_REGULAR, hitShare: 1 };
export const STOP_LEANER: Stopper = { ...STOP_NEW, leans: true, reads: 0, spam: 0 };

export function createStopper(k: Stopper, rng: Rng): (m: Match) => void {
  const past: { id: string; p: Vec }[] = [];
  let seen: unknown = null;
  let answer = -1;
  let shotSeen = 0;
  let react = 0;
  let miss: Vec = { x: 0, y: 0 };
  return (m) => {
    m.moveIntent = { x: 0, y: 0 };
    const shot = m.ball.shot;
    if (m.saving && shot) {
      if (shot.hold > 0) return; // still watching the wind-up
      if (shotSeen === 0) {
        react = (k.save ?? 9) + rng.range(-0.08, 0.08);
        miss = rng.pointInCircle(k.saveError);
      }
      shotSeen += 1 / 60;
      if (shotSeen < react) return;
      // They follow the ring as it looked a moment ago, with an unsteady thumb that settles.
      const ring = landingRing(shot.final, shot.blur, (shotSeen - react) / STOP.SAVE_TIME).at;
      const off = shotSeen < react + 0.25 ? 1 : 0.6;
      m.moveStick({ u: ring.u + miss.x * off, h: ring.h + (miss.y * off) / 2 });
      return;
    }
    shotSeen = 0;
    const c = m.carrier;
    const me = m.controlled;
    if (c?.role !== 'ATT' || !me) return;
    past.push({ id: c.id, p: { ...c.pos } });
    if (k.lag !== null) {
      const at = past[Math.max(0, past.length - 1 - Math.round(k.lag * 60))];
      const spot = containTarget(at.id === c.id ? at.p : c.pos, 2);
      const d = sub(spot, me.pos);
      m.moveIntent = dist(spot, me.pos) > 0.3 ? norm(d) : { x: 0, y: 0 };
    }
    const close = dist(c.pos, me.pos) < 2.7;
    const cue = m.attack?.tell ?? (m.attack?.windup != null ? 'SHOT' : null);
    if (cue && cue !== seen && close && rng.chance(k.reads)) answer = k.reaction + rng.range(-0.06, 0.06);
    seen = cue;
    m.setBody(k.leans && close);
    if (answer >= 0 && (answer -= 1 / 60) < 0) {
      if (rng.chance(k.hitShare ?? 0)) m.lunge(sub(c.pos, me.pos));
      else if (m.attack?.tell && rng.chance(0.5)) m.lunge(m.attack.tell.dir);
      else m.poke();
    } else if (close && rng.chance((k.hits ?? 0) / 60)) m.lunge(sub(c.pos, me.pos));
    else if (close && rng.chance(k.spam / 60)) m.poke();
  };
}

/** One Team B possession, until somebody scores, it's stopped, or you win the ball. */
export function playStand(seed: number, k: Stopper): { m: Match; seconds: number } {
  const m = new Match(seed);
  m.playDefense = true;
  m.startDefense();
  const bot = createStopper(k, new Rng(seed * 7919 + 1));
  let frames = 0;
  while (m.canDefend() && frames++ < 60 * 60) {
    bot(m);
    m.step(m.timeScale() / 60, 1 / 60);
  }
  return { m, seconds: frames / 60 };
}

/** Decides what a simulated player does each frame of live play. */
export function createBot(k: Skill, rng: Rng): (m: Match) => void {
  let tapIn = -1;
  let seen: unknown = null;
  let shotLeft = 0;
  let slides = 0;
  let side = rng.chance(0.5) ? 1 : -1;
  return (m) => {
    const c = m.carrier;
    if (c?.team === 'HOME' && c.role === 'ATT') {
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
export function playGame(seed: number, k: Skill, tapEvery = Infinity, stopper: Stopper | null = null): { m: Match; minutes: number } {
  const m = new Match(seed);
  const rng = new Rng(seed * 7919 + 1);
  const bot = createBot(k, rng);
  m.playDefense = stopper !== null;
  const defend = stopper && createStopper(stopper, rng);
  m.newGame();
  let sinceGo = 0;
  let sinceTap = 0;
  let frames = 0;
  while (m.state !== 'FINAL' && frames < 60 * 60 * 30) {
    frames++;
    if (m.canDefend()) defend?.(m);
    else if (m.state === 'LIVE') bot(m);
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
