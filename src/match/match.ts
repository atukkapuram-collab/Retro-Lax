/**
 * The on-field prototype, with no canvas code, so it can be unit-tested headless.
 *
 * Both teams' possessions are LIVE; `side` says whether you're attacking or defending. The attack always
 * runs toward small y: on defense the lineup swaps teams and the camera shows the field from the other
 * end (`flipped`). With playDefense off, Team B's turn is CPU (text you tap through) → CPU_RESULT.
 *
 * Flow: LIVE (you carry the ball; aiming a pass or shot slows time) → a terminal result
 * (GOAL / SAVE / WIDE / PICKED OFF / TURNOVER / OUT) → RESULT pause → the other team's ball.
 * Apart from goals and quarter ends, the ball changes hands without moving anyone: turnOver() swaps the sides
 * in place. After a save the goalie throws it out; a dead ball is picked up by the nearest player (Pickup).
 * Posts, drops and knock-downs keep the play LIVE as loose balls.
 *
 * Around that, a game: FACEOFF at the start of each quarter and after every goal, a BREAK when a
 * quarter runs out, sudden-death overtime if it's tied, then FINAL. nextPhase() decides what's next.
 */
import { ATTACK, BALL, CHECK, CLOCK, CPU_ATTACK, DEFENDER, DIFFICULTY, DODGE, FACEOFF, FIELD, FLOW, GOALIE, HUD, PASS, PROTOTYPE, SHOT, STOP, TEAMMATE, TIME } from '../data/balance';
import { PALETTE } from '../data/palette';
import { mirror } from '../core/camera';
import { Rng } from '../core/rng';
import { add, clamp, dist, dot, len, limit, norm, rotate, scale, sub, vec, type Vec, type Vec3 } from '../core/vec';
import { createBall, createPlayers, type Ball, type FacePoint, type Player, type ShotType, type Team } from './entities';
import { FAR_GOAL_LINE_Y, GOAL_CENTER, GOAL_LINE_Y, MIDFIELD_Y, RESTRAINING_Y, aroundCrease, clampToField, distToGoal, inShootingRange, isInField, pushOutOfCrease } from './field';
import { createFaceoff, stepFaceoff, tapFaceoff, type Faceoff } from './faceoff';
import { arrive, carryPos, maxSpeed, resolveCollisions, stepLooseBall, stepPlayer } from './physics';
import {
  catchChance,
  interceptChance,
  passAimPoint,
  passErrorRadius,
  passPull01,
  passSpeed,
  pickReceiver,
  solvePassTrajectory,
  trajectoryPoint,
} from './passing';
import {
  applySpread,
  buildShotPath,
  clampToFrame,
  classifyOutcome,
  classifyShotType,
  faceDistance,
  projectToFace,
  shotPathPoint,
  shotPower,
  shotSpeed,
  spreadRadius,
} from './shooting';
import { PositionHistory, defenderReaction, markTarget, pursue } from './ai/defender';
import { blockChance, carelessRate, containTarget, cushion, inShotLane, isBeaten, pokeChance, type CarrierRead } from './ai/checks';
import { createAttackBrain, pickShot, stepAttack, type AttackBrain } from './ai/attacker';
import { goalieHome, goalieReactionDelay, saveChance, stepFacePoint, stepStick, stickSaveChance } from './ai/goalie';
import { createTeammateBrain, teammateTarget, type TeammateBrain } from './ai/teammate';

export type ResultKind = 'GOAL' | 'SAVE' | 'WIDE' | 'PICKED OFF' | 'TURNOVER' | 'OUT' | 'SHOT CLOCK';
export type CpuOutcome = 'GOAL' | 'SAVE' | 'MISS' | 'TURNOVER';

/** Team B's simulated possession. The outcome is rolled up front and revealed at the end. */
export interface CpuAttack {
  /** What Team B does, in order. */
  steps: string[];
  index: number;
  /** Real seconds until the next step. */
  timer: number;
  /** Game-clock seconds each step uses, so tapping through costs the same as watching. */
  clockPerStep: number;
  outcome: CpuOutcome;
}
type Tone = 'good' | 'bad' | 'warn' | 'neutral';

export interface Pop {
  text: string;
  color: string;
  ttl: number;
  life: number;
  big: boolean;
}

export interface PassAim {
  kind: 'PASS';
  /** Drag in canvas px, turned to field directions. The throw goes the opposite way. */
  pull: Vec;
  realTime: number;
}

export interface ShotAim {
  kind: 'SHOT';
  u: number;
  h: number;
  realTime: number;
  power: number;
}

export type Aim = PassAim | ShotAim;

export interface Stats {
  goals: number;
  shots: number;
  saves: number;
  wide: number;
  posts: number;
  turnovers: number;
  /** Balls lost to a poke. */
  strips: number;
  /** Times help defense came over. */
  slides: number;
  /** Shots blocked by a defender in the way. */
  blocks: number;
  /** Pokes dodged with good timing. */
  ankles: number;
  passes: number;
  catches: number;
  /** Team B shots your goalie saved. */
  stops: number;
  /** Balls you took away on defense. */
  steals: number;
  faceoffsWon: number;
}

const noStats = (): Stats => ({
  goals: 0, shots: 0, saves: 0, wide: 0, posts: 0, turnovers: 0, strips: 0, slides: 0, blocks: 0, ankles: 0, passes: 0, catches: 0, stops: 0, steals: 0, faceoffsWon: 0,
});

export interface DebugInfo {
  lastCatchP: number | null;
  lastSaveP: number | null;
  lastInterceptP: number | null;
  lastSpread: number | null;
}

export interface ShotPreview {
  aim: FacePoint;
  spread: number;
  power: number;
  type: ShotType;
  goalieFace: FacePoint;
}

const TONE_COLOR: Record<Tone, string> = {
  good: PALETTE.GOOD,
  bad: PALETTE.BAD,
  warn: PALETTE.WARN,
  neutral: PALETTE.NEUTRAL,
};

export function rollCpuOutcome(rng: Rng): CpuOutcome {
  if (rng.chance(CPU_ATTACK.GOAL_CHANCE * (1 + DIFFICULTY.cpuSimBoost))) return 'GOAL';
  const { SAVE_WEIGHT: s, MISS_WEIGHT: w, TURNOVER_WEIGHT: t } = CPU_ATTACK;
  const roll = rng.range(0, s + w + t);
  return roll < s ? 'SAVE' : roll < s + w ? 'MISS' : 'TURNOVER';
}

const CPU_OPENERS = ['BRINGS IT UP THE FIELD', 'CLEARS IT OVER MIDFIELD', 'PUSHES THE FAST BREAK'];
const CPU_MIDDLES = [
  'SWINGS IT TO THE WING',
  'DODGES DOWN THE ALLEY',
  'WORKS IT BEHIND THE GOAL',
  'SPINS OFF A CHECK',
  'SKIPS IT ACROSS THE FIELD',
  'CUTS HARD TO THE CREASE',
];
const CPU_SHOTS = ['WINDS UP FROM THE TOP...', 'SHOOTS ON THE RUN...', 'FIRES FROM THE CREASE...'];
const CPU_LOSSES = ['FORCES A PASS INSIDE...', 'DODGES INTO TRAFFIC...'];

/** The actions leading up to the outcome. */
export function cpuSteps(rng: Rng, outcome: CpuOutcome): string[] {
  const middles = [...CPU_MIDDLES];
  const steps = [rng.pick(CPU_OPENERS)];
  const n = CPU_ATTACK.MIN_MIDDLE_STEPS + Math.floor(rng.range(0, CPU_ATTACK.MAX_MIDDLE_STEPS - CPU_ATTACK.MIN_MIDDLE_STEPS + 1));
  for (let i = 0; i < n; i++) {
    const pick = rng.pick(middles);
    middles.splice(middles.indexOf(pick), 1);
    steps.push(pick);
  }
  steps.push(rng.pick(outcome === 'TURNOVER' ? CPU_LOSSES : CPU_SHOTS));
  return steps;
}

/** Where to draw the goalie's stick after a goal: never on the ball, or it would look like a save. */
function beatenFace(face: FacePoint, ball: FacePoint): FacePoint {
  if (faceDistance(face, ball) >= GOALIE.BEATEN_GAP_YD) return face;
  return { u: ball.u + (ball.u > 0 ? -1 : 1) * (GOALIE.BEATEN_GAP_YD / (FIELD.GOAL_WIDTH / 2)), h: face.h };
}

/** The last shot, kept through the result pause so the HUD can show how it ended. */
export interface ShotResult {
  kind: 'GOAL' | 'SAVE' | 'WIDE';
  final: FacePoint;
  goalieFace: FacePoint;
  /** Team B took it. */
  against: boolean;
}

/** The same lineup with the teams swapped: Team B attacks, you defend. */
const DEFENSE_LINEUP = PROTOTYPE.PLAYERS.map((p) => ({ ...p, team: (p.team === 'HOME' ? 'AWAY' : 'HOME') as Team }));

/** Your goalie when you attack, theirs when they do: the one at the far end. */
const KEEPER = ((g) => ({ ...g, id: 'G2', name: 'ANCHOR', role: 'KEEPER' as const, x: GOAL_CENTER.x, y: FAR_GOAL_LINE_Y - 1.4 }))(
  PROTOTYPE.PLAYERS.find((p) => p.role === 'GOALIE')!,
);

/** Who gets the ball once a result has shown, and where. */
interface Pickup {
  playerId: string;
  /** Where the ball went dead. Null = the goalie already has it. */
  spot: Vec | null;
  /** It goes to the other team. */
  flips: boolean;
}

export class Match {
  readonly rng: Rng;
  players: Player[] = [];
  ball: Ball = createBall();
  time = 0;
  state: 'LIVE' | 'RESULT' | 'CPU' | 'CPU_RESULT' | 'FACEOFF' | 'BREAK' | 'FINAL' = 'LIVE';
  resultTimer = 0;
  lastResult: ResultKind | null = null;
  shotResult: ShotResult | null = null;
  controlledId = '';
  aim: Aim | null = null;
  /** Joystick / keyboard direction, length 0..1. */
  moveIntent: Vec = vec();
  stats: Stats = noStats();
  /** Team B's numbers from the possessions you defended. */
  theirStats: Stats = noStats();
  side: 'OFFENSE' | 'DEFENSE' = 'OFFENSE';
  /** Play Team B's possessions live, or tap through them as text. The game turns this on. */
  playDefense = false;
  score: Record<Team, number> = { HOME: 0, AWAY: 0 };
  /** One entry per quarter played, plus one for overtime. */
  scoreByQuarter: Record<Team, number>[] = [{ HOME: 0, AWAY: 0 }];
  faceoff: Faceoff | null = null;
  /** The quarter's clock has run out; it ends as soon as the action does. */
  private periodOver = false;
  /** The last play ended in a goal, so a faceoff comes next. */
  private justScored = false;
  private pickup: Pickup | null = null;
  /** Real seconds until a goalie holding the ball throws it. */
  private outlet = 0;
  /** The ball is loose off a faceoff: nobody has had it yet. */
  private scramble = false;
  /** Team whose ball it is (or last was, while it's loose). */
  possession: Team = 'HOME';
  quarter = 1;
  /** Seconds left to shoot. */
  shotClock: number = CLOCK.SHOT_CLOCK;
  cpu: CpuAttack | null = null;
  /** Real seconds since you got the ball. */
  playTime = 0;
  /** Game-clock seconds left in the quarter. */
  clock = CLOCK.QUARTER_SECONDS;
  pops: Pop[] = [];
  debug: DebugInfo = { lastCatchP: null, lastSaveP: null, lastInterceptP: null, lastSpread: null };

  /** Your dodge: burst time left, where to, and what's left of the cooldown and of being open after a wasted one. */
  dodging = { time: 0, dir: vec(), cooldown: 0, exposed: 0 };
  /** Who the last slide left open. */
  leftOpenId: string | null = null;
  /** Your moves on defense. `body` is held; the rest are seconds left. */
  stopping = { body: false, lunge: 0, hit: false, dir: vec(), recover: 0, cooldown: 0 };
  /** Team B's ball carrier's thinking. */
  attack: AttackBrain | null = null;
  /** Real seconds since the match was created. */
  realTime = 0;
  private slowmo = 0;
  private beatenFor = 0;
  private slideCooldown = 0;
  /** Passes thrown to each player this possession: defenders read repeats. */
  private passesTo = new Map<string, number>();

  private history = new PositionHistory(1.5);
  private brains = new Map<string, TeammateBrain>();

  constructor(seed: number = PROTOTYPE.SEED) {
    this.rng = new Rng(seed);
    this.resetPlay();
  }

  /* ───────────── Setup ───────────── */

  /** A fresh game from the opening faceoff. (A new Match starts straight in live play.) */
  newGame(): void {
    this.stats = noStats();
    this.theirStats = noStats();
    this.score = { HOME: 0, AWAY: 0 };
    this.scoreByQuarter = [{ HOME: 0, AWAY: 0 }];
    this.quarter = 1;
    this.startPeriod();
  }

  get overtime(): boolean {
    return this.quarter > CLOCK.QUARTERS;
  }

  private startPeriod(): void {
    this.clock = this.playDefense ? CLOCK.LIVE_QUARTER_SECONDS : CLOCK.QUARTER_SECONDS;
    this.periodOver = false;
    this.startFaceoff();
  }

  private startFaceoff(): void {
    this.resetPlay();
    this.pops = [];
    this.state = 'FACEOFF';
    this.justScored = false;
    const us = this.controlled ?? this.players[0];
    const them = this.defenders().find((d) => d.marksId === us.id) ?? this.defenders()[0];
    this.toLoose();
    this.ball.state = 'DEAD';
    this.ball.pos = { x: GOAL_CENTER.x, y: MIDFIELD_Y };
    this.ball.z = 0;
    for (const [side, team] of [[1, this.attackers()], [-1, this.defenders()]] as const) {
      const wings = team.filter((p) => p !== us && p !== them).sort((a, b) => a.pos.x - b.pos.x);
      wings.forEach((p, i) => {
        p.pos = { x: GOAL_CENTER.x + (i ? 1 : -1) * FACEOFF.WING_X, y: MIDFIELD_Y + side * FACEOFF.WING_BACK };
      });
    }
    us.pos = { x: GOAL_CENTER.x, y: MIDFIELD_Y + 1.4 };
    them.pos = { x: GOAL_CENTER.x, y: MIDFIELD_Y - 1.4 };
    us.facing = { x: 0, y: -1 };
    them.facing = { x: 0, y: 1 };
    this.faceoff = createFaceoff(this.rng, them.ratings.faceoff, us.ratings.faceoff);
  }

  /** The winner knocks it back to their side, and it's a loose ball for anyone. */
  private endFaceoff(): void {
    const won = this.faceoff?.result === 'WON';
    const early = this.faceoff?.result === 'EARLY';
    this.faceoff = null;
    this.state = 'LIVE';
    this.scramble = true;
    this.playTime = 0;
    const b = this.ball;
    b.state = 'LOOSE';
    const angle = this.rng.range(FACEOFF.BALL_ANGLE_MIN, FACEOFF.BALL_ANGLE_MAX) * (this.rng.chance(0.5) ? 1 : -1);
    b.vel = scale(rotate({ x: 0, y: won ? 1 : -1 }, angle), this.rng.range(FACEOFF.BALL_SPEED_MIN, FACEOFF.BALL_SPEED_MAX));
    for (const p of this.players) if (Math.abs(p.pos.x - b.pos.x) < 1) p.scoopLock = FACEOFF.CENTER_LOCK;
    this.pop(won ? 'YOU WON IT! GRAB IT!' : early ? 'TOO EARLY! CHASE IT!' : 'TOO SLOW! CHASE IT!', won ? 'good' : 'bad', false);
  }

  /** What follows a finished play. */
  private nextPhase(): void {
    const tied = this.score.HOME === this.score.AWAY;
    if (!tied && (this.overtime || (this.periodOver && this.quarter === CLOCK.QUARTERS))) {
      this.pausePlay('FINAL', CLOCK.FINAL_TAP_GUARD);
    } else if (this.periodOver) this.pausePlay('BREAK', CLOCK.BREAK_TIME);
    else if (this.justScored) this.startFaceoff();
    else if (this.pickup && !(this.pickup.flips && !this.flipped && !this.playDefense)) this.pickUp(this.pickup);
    else if (this.state === 'RESULT' && this.possession === 'AWAY') this.startTheirBall();
    else {
      this.resetPlay();
      this.pop('OUR BALL', 'good', false);
    }
  }

  private pausePlay(state: 'BREAK' | 'FINAL', timer: number): void {
    this.state = state;
    this.resultTimer = timer;
    this.aim = null;
    this.cpu = null;
    this.shotResult = null;
    this.slowmo = 0;
    this.pops = [];
  }

  private addGoal(team: Team): void {
    this.score[team]++;
    this.scoreByQuarter[this.scoreByQuarter.length - 1][team]++;
    this.justScored = true;
  }

  /** Your ball, out top. */
  resetPlay(): void {
    this.startPossession('OFFENSE');
  }

  private startTheirBall(): void {
    this.possession = 'AWAY';
    if (this.playDefense) this.startDefense();
    else this.startCpuAttack();
  }

  startDefense(): void {
    this.startPossession('DEFENSE');
    for (const p of [this.carrier, this.controlled]) if (p) p.pos.y += ATTACK.START_BACK;
    this.history.clear();
    this.shotClock = CLOCK.DEFENSE_SHOT_CLOCK;
    this.pops = [];
    this.pop('DEFENSE!', 'bad', false);
  }

  /** Whether play carries on when this team gets the ball, rather than going to quick text. */
  private flowsTo(team: Team): boolean {
    return team === 'HOME' || this.playDefense;
  }

  /** Play goes on from a save, or from where the ball went dead. */
  private pickUp(next: Pickup): void {
    const p = this.player(next.playerId);
    if (!p) return this.resetPlay();
    if (next.spot) p.pos = { ...next.spot };
    if (next.flips) {
      this.turnOver(p);
      return;
    }
    // The attacking team backed it up and keeps it.
    this.state = 'LIVE';
    this.pickup = null;
    this.lastResult = null;
    this.shotResult = null;
    this.playTime = 0;
    this.shotClock = this.flipped ? CLOCK.DEFENSE_SHOT_CLOCK : CLOCK.SHOT_CLOCK;
    p.facing = norm(sub(GOAL_CENTER, p.pos));
    this.giveBall(p);
    if (this.flipped) this.attack = createAttackBrain(this.rng);
    else this.controlledId = p.id;
    this.pop(this.flipped ? 'THEIR BALL' : 'OUR BALL', 'good', false);
  }

  /** The other team has it: everyone stays where they are and the attack turns around. */
  private turnOver(winner: Player): void {
    const defenders = this.defenders();
    const attackers = this.attackers();
    const fromGoalie = winner.role === 'GOALIE';
    const oldGoalie = this.goalie();
    const oldKeeper = this.keeper();
    const upOrder = fromGoalie ? defenders : [winner, ...defenders.filter((d) => d !== winner)];
    const backOrder = upOrder.map((d) => attackers.find((a) => a.id === d.marksId) ?? attackers[0]);
    const stick = this.moveIntent;
    this.startPossession(this.flipped ? 'OFFENSE' : 'DEFENSE');
    const place = (p: Player, was: Player | undefined): void => {
      if (!was) return;
      p.pos = mirror(was.pos);
      p.vel = scale(was.vel, -1);
      p.facing = scale(was.facing, -1);
      p.stun = was.stun;
    };
    this.attackers().forEach((p, i) => place(p, upOrder[i]));
    this.defenders().forEach((p, i) => place(p, backOrder[i]));
    place(this.goalie(), oldKeeper);
    place(this.keeper(), oldGoalie);
    this.moveIntent = scale(stick, -1);
    this.history.clear();
    this.shotClock = this.flipped ? CLOCK.THEIR_CLEAR_SHOT_CLOCK : CLOCK.CLEAR_SHOT_CLOCK;
    if (fromGoalie) {
      const k = this.keeper();
      k.vel = vec();
      k.facing = { x: 0, y: -1 };
      this.giveBall(k);
      this.outlet = this.flipped ? this.rng.range(FLOW.THEIR_OUTLET_MIN, FLOW.THEIR_OUTLET_MAX) : FLOW.OUTLET_TIME;
      if (!this.flipped) this.controlledId = k.id;
      return;
    }
    this.giveBall(this.attackers()[0]);
    this.pop(this.flipped ? 'GET BACK!' : 'RUN IT UP', 'good', false);
  }

  /** Your goalie has the ball and is waiting for you to pick who to throw to. */
  get throwingOut(): boolean {
    return this.state === 'LIVE' && !this.flipped && this.carrier?.role === 'KEEPER';
  }

  /** Throws it out to a teammate, or to whoever is most open. */
  throwOut(to: Player | null = null): boolean {
    const k = this.carrier;
    if (this.state !== 'LIVE' || k?.role !== 'KEEPER') return false;
    const room = (p: Player): number => Math.min(...this.defenders().map((d) => dist(d.pos, p.pos)));
    const mate = to ?? [...this.attackers()].sort((a, b) => room(b) - room(a))[0];
    if (!mate) return false;
    this.aim = null;
    const at = add(mate.pos, scale(mate.vel, 0.5));
    this.doPass({ kind: 'PASS', pull: scale(sub(k.pos, at), PASS.MAX_PULL_PX / PASS.MAX_THROW_YD), realTime: 0 }, mate);
    return true;
  }

  /** The teammate a tap on the field picks, if it's near one. */
  teammateAt(p: Vec): Player | null {
    const mate = this.nearest(this.attackers(), p);
    return mate && dist(mate.pos, p) <= FLOW.TAP_YD ? mate : null;
  }

  private startPossession(side: 'OFFENSE' | 'DEFENSE'): void {
    const j = PROTOTYPE.START_JITTER;
    this.side = side;
    const lineup = side === 'OFFENSE' ? PROTOTYPE.PLAYERS : DEFENSE_LINEUP;
    this.players = createPlayers([...lineup, { ...KEEPER, team: side === 'OFFENSE' ? 'HOME' : 'AWAY' }], () => this.rng.range(-j, j));
    if (side === 'DEFENSE') for (const p of this.players) p.facing = p.role === 'ATT' ? { x: 0, y: -1 } : { x: 0, y: 1 };
    this.stopping = { body: false, lunge: 0, hit: false, dir: vec(), recover: 0, cooldown: 0 };
    this.attack = side === 'DEFENSE' ? createAttackBrain(this.rng) : null;
    this.ball = createBall();
    const starterId = PROTOTYPE.PLAYERS.find((p) => p.hasBall)?.id;
    const carrier = this.players.find((p) => p.id === starterId) ?? this.players[0];
    carrier.facing = norm(sub(GOAL_CENTER, carrier.pos));
    this.giveBall(carrier);
    this.controlledId = side === 'OFFENSE' ? carrier.id : (this.defenders().find((d) => d.marksId === carrier.id)?.id ?? '');
    this.state = 'LIVE';
    this.resultTimer = 0;
    this.lastResult = null;
    this.shotResult = null;
    this.cpu = null;
    this.faceoff = null;
    this.justScored = false;
    this.pickup = null;
    this.scramble = false;
    this.playTime = 0;
    this.shotClock = CLOCK.SHOT_CLOCK;
    this.aim = null;
    this.dodging = { time: 0, dir: vec(), cooldown: 0, exposed: 0 };
    this.leftOpenId = null;
    this.slowmo = 0;
    this.beatenFor = 0;
    this.slideCooldown = 0;
    this.passesTo.clear();
    this.history.clear();
    this.brains.clear();
    for (const p of this.attackers()) this.brains.set(p.id, createTeammateBrain(this.rng, p.pos));
  }

  /* ───────────── Queries ───────────── */

  player(id: string | null): Player | null {
    if (!id) return null;
    return this.players.find((p) => p.id === id) ?? null;
  }

  get carrier(): Player | null {
    return this.ball.state === 'HELD' ? this.player(this.ball.ownerId) : null;
  }

  get controlled(): Player | null {
    return this.player(this.controlledId);
  }

  /** The attack always runs toward small y, so on defense the camera shows the field from the other end. */
  get flipped(): boolean {
    return this.side === 'DEFENSE';
  }

  /** Numbers for whichever team is attacking. */
  private get book(): Stats {
    return this.flipped ? this.theirStats : this.stats;
  }

  /** The three field players of the attacking team. */
  attackers(): Player[] {
    return this.players.filter((p) => p.role === 'ATT');
  }

  defenders(): Player[] {
    return this.players.filter((p) => p.role === 'DEF');
  }

  goalie(): Player {
    const g = this.players.find((p) => p.role === 'GOALIE');
    if (!g) throw new Error('no goalie');
    return g;
  }

  /** The attacking team's own goalie, at the far end. */
  keeper(): Player {
    const k = this.players.find((p) => p.role === 'KEEPER');
    if (!k) throw new Error('no keeper');
    return k;
  }

  teammatesOf(p: Player): Player[] {
    return this.attackers().filter((a) => a.id !== p.id);
  }

  canPass(): boolean {
    const c = this.carrier;
    return this.state === 'LIVE' && !this.aim && !!c && c.team === 'HOME';
  }

  canShoot(): boolean {
    const c = this.carrier;
    return this.canPass() && !!c && inShootingRange(c.pos);
  }

  /** Whether presses mean defensive moves (or a save) right now. */
  canDefend(): boolean {
    return this.state === 'LIVE' && this.flipped;
  }

  /** A Team B shot is on its way and you're the goalie. */
  get saving(): boolean {
    return this.canDefend() && this.ball.state === 'SHOT';
  }

  timeScale(): number {
    // Every shot at you takes the same real time to arrive, long enough to read and react.
    if (this.saving && this.ball.shot) return Math.min(1, this.ball.shot.path.duration / STOP.SAVE_TIME);
    const drama = this.slowmo > 0 ? DODGE.SLOWMO_SCALE : 1;
    if (!this.aim) return drama;
    return this.aim.kind === 'PASS' ? TIME.BULLET_SCALE_PASS : TIME.BULLET_SCALE_SHOT;
  }

  /* ───────────── Aiming API (called by controls) ───────────── */

  beginPassAim(): boolean {
    if (!this.canPass()) return false;
    this.aim = { kind: 'PASS', pull: vec(), realTime: 0 };
    return true;
  }

  setPassPull(pull: Vec): void {
    if (this.aim?.kind === 'PASS') this.aim.pull = { ...pull };
  }

  /** Throws, or cancels if the pull is too short to mean it. */
  releasePass(): void {
    if (this.aim?.kind !== 'PASS') return;
    const aim = this.aim;
    this.aim = null;
    this.doPass(aim);
  }

  beginShotAim(): boolean {
    if (!this.canShoot()) return false;
    this.aim = { kind: 'SHOT', u: 0, h: SHOT.AIM_DEFAULT_H, realTime: 0, power: shotPower(0) };
    return true;
  }

  /** Turns a pass aim into a shot: the player held still instead of sliding. */
  passToShot(): boolean {
    const c = this.carrier;
    if (this.aim?.kind !== 'PASS' || this.state !== 'LIVE' || !c || !inShootingRange(c.pos)) return false;
    this.aim = null;
    return this.beginShotAim();
  }

  setShotAim(u: number, h: number): void {
    if (this.aim?.kind !== 'SHOT') return;
    this.aim.u = clamp(u, -SHOT.AIM_MAX_U, SHOT.AIM_MAX_U);
    this.aim.h = clamp(h, 0, SHOT.AIM_MAX_H);
  }

  releaseShot(): void {
    if (this.aim?.kind !== 'SHOT') return;
    const aim = this.aim;
    this.aim = null;
    this.doShot(aim);
  }

  cancelAim(): void {
    this.aim = null;
  }

  /**
   * Bursts the way you're pushing (or away from the defender if you aren't). Any time during a
   * poke's warning, the defender stumbles. Used for nothing, it leaves you open for a moment.
   */
  dodge(): boolean {
    const c = this.carrier;
    if (!this.canPass() || c?.role !== 'ATT' || this.dodging.cooldown > 0) return false;
    const d = this.nearest(this.defenders().filter((p) => p.stun <= 0), c.pos);
    let dir = norm(this.moveIntent);
    if (len(dir) === 0) {
      // Sidestep: across the defender, on the side you're already on.
      const to = d ? norm(sub(d.pos, c.pos)) : { x: 0, y: -1 };
      const side = { x: -to.y, y: to.x };
      dir = side.x * (c.pos.x - GOAL_CENTER.x) >= 0 ? side : scale(side, -1);
    }
    c.vel = scale(dir, maxSpeed(c, true) * DODGE.SPEED_MULT);
    const beaten = this.defenders().filter(
      (p) => p.poke?.phase === 'WINDUP' && dist(p.pos, c.pos) <= CHECK.RANGE,
    );
    this.dodging = { time: DODGE.TIME, dir, cooldown: DODGE.COOLDOWN, exposed: beaten.length ? 0 : DODGE.TIME + DODGE.EXPOSED_TIME };
    for (const p of beaten) {
      p.poke = null;
      p.stun = DODGE.STUMBLE;
      p.exposure = 0;
      p.pokeCooldown = CHECK.COOLDOWN;
    }
    if (beaten.length) {
      this.stats.ankles++;
      this.slowmo = DODGE.SLOWMO_TIME;
      this.pop('ANKLES!', 'good', true);
    }
    return true;
  }

  /* ───────────── Defense API (called by controls) ───────────── */

  private canMakeMove(): Player | null {
    const d = this.controlled;
    if (!this.canDefend() || this.saving || !d || d.role !== 'DEF' || d.stun > 0) return null;
    return this.stopping.recover > 0 || this.stopping.cooldown > 0 || this.stopping.lunge > 0 ? null : d;
  }

  /** Tap: one quick jab. Lands or misses right away; a miss leaves you off balance. */
  poke(): boolean {
    const d = this.canMakeMove();
    const c = this.carrier;
    if (!d) return false;
    d.poke = { phase: 'RECOVER', time: CHECK.RECOVER }; // draws the jab
    this.stopping.cooldown = STOP.POKE_RECOVER + STOP.POKE_COOLDOWN;
    if (c?.role === 'ATT' && dist(c.pos, d.pos) <= CHECK.REACH && !this.attack?.burst) {
      d.facing = norm(sub(c.pos, d.pos));
      const read = { ...this.readCarrier(d, c), shooting: this.attack?.windup != null };
      const cue = this.attack?.tell || read.shooting ? STOP.TELL_BONUS : 1;
      if (this.rng.chance(Math.min(CHECK.HIT_MAX, pokeChance(read, d.ratings.defense, c.ratings.stickSkill, false) * STOP.POKE_HIT * cue))) {
        this.strip(d, c);
        return true;
      }
    }
    this.stopping.recover = STOP.POKE_RECOVER;
    return true;
  }

  /** Hold: lean on the carrier. */
  setBody(on: boolean): void {
    this.stopping.body = on && this.canDefend() && !this.saving;
  }

  /**
   * Swipe: a burst that way with the stick out. Right at the ball carrier it's a body check,
   * unless they're already dodging: then you're cutting them off.
   */
  lunge(dir: Vec): boolean {
    const d = this.canMakeMove();
    if (!d || len(dir) === 0) return false;
    const c = this.carrier;
    const to = c ? sub(c.pos, d.pos) : vec();
    const hit = c?.role === 'ATT' && !this.attack?.burst && len(to) <= STOP.HIT_RANGE && dot(norm(dir), norm(to)) >= STOP.HIT_COS;
    this.stopping = { body: false, lunge: STOP.LUNGE_TIME, hit, dir: norm(hit ? to : dir), recover: 0, cooldown: 0 };
    return true;
  }

  /** A body check arriving: they go down and often lose the ball, or they see it coming and you're out of the play. */
  private bodyCheck(d: Player, c: Player): void {
    const g = this.stopping;
    const a = this.attack;
    const into = norm(sub(c.pos, d.pos));
    const legal = dot(c.facing, scale(into, -1)) >= STOP.HIT_LEGAL_COS;
    const cue = a?.tell || a?.windup != null;
    g.lunge = 0;
    g.hit = false;
    if (!legal || !this.rng.chance(cue ? STOP.HIT_LAND_CUE : STOP.HIT_LAND)) {
      this.missHit();
      return;
    }
    g.recover = STOP.HIT_LAND_RECOVER;
    if (a) {
      a.tell = null;
      a.burst = null;
      a.windup = null;
    }
    if (this.rng.chance(STOP.HIT_JAR)) this.strip(d, c);
    c.stun = STOP.HIT_STUMBLE;
    c.vel = scale(into, STOP.BODY_PUSH * 2);
    this.slowmo = DODGE.SLOWMO_TIME;
    this.pop('BIG HIT!', 'bad', true);
  }

  private missHit(): void {
    const g = this.stopping;
    g.hit = false;
    g.recover = STOP.HIT_MISS_RECOVER;
    this.pop('MISSED!', 'good', false);
    g.cooldown = STOP.HIT_MISS_RECOVER + STOP.LUNGE_COOLDOWN;
  }

  /** Drag while a shot is coming: sends the goalie's stick toward a spot on the goal face, until the ball arrives. */
  moveStick(to: FacePoint): boolean {
    const s = this.ball.shot;
    if (!this.saving || !s) return false;
    s.stick = clampToFrame(to);
    return true;
  }

  /** Where the goalie's stick is headed. */
  get stickTarget(): FacePoint | null {
    const s = this.saving ? this.ball.shot : null;
    return s ? (s.stick ?? s.goalieFace) : null;
  }

  private bodying(): boolean {
    const d = this.controlled;
    const c = this.carrier;
    return this.flipped && this.stopping.body && this.stopping.recover <= 0 && !!d && d.stun <= 0 && c?.role === 'ATT' && dist(d.pos, c.pos) <= STOP.BODY_RANGE;
  }

  /** Who you're playing as: whoever guards the ball, or is closest to it when it's loose. */
  private updateControl(): void {
    const ball = this.ball;
    const manId = ball.state === 'PASS' ? ball.pass?.receiverId : this.carrier?.id;
    let next = this.defenders().find((d) => d.marksId === manId);
    if (ball.state === 'LOOSE') {
      const near = this.nearest(this.defenders().filter((d) => d.stun <= 0), ball.pos);
      const me = this.controlled;
      if (near && (!me || me.stun > 0 || dist(near.pos, ball.pos) + STOP.SWITCH_LEAD < dist(me.pos, ball.pos))) next = near;
    }
    if (!next || next.id === this.controlledId) return;
    this.controlledId = next.id;
    this.stopping = { ...this.stopping, lunge: 0, hit: false, recover: 0, cooldown: 0 };
  }

  private updateDefense(dt: number): void {
    const g = this.stopping;
    const wasLunging = g.lunge > 0;
    g.lunge = Math.max(0, g.lunge - dt);
    g.recover = Math.max(0, g.recover - dt);
    g.cooldown = Math.max(0, g.cooldown - dt);
    if (wasLunging && g.lunge === 0 && g.hit) this.missHit();
    else if (wasLunging && g.lunge === 0) {
      g.recover = STOP.LUNGE_RECOVER;
      g.cooldown = STOP.LUNGE_RECOVER + STOP.LUNGE_COOLDOWN;
    }
    const d = this.controlled;
    if (d?.poke) {
      d.poke.time -= dt;
      if (d.poke.time <= 0) d.poke = null;
    }
    const c = this.carrier;
    if (!d || !c || !this.attack || c.role !== 'ATT') return;

    if (c.stun > 0) {
      c.desiredVel = vec(); // on the ground, if they held on to it
      return;
    }
    if (g.hit && g.lunge > 0 && dist(d.pos, c.pos) <= STOP.HIT_CONTACT) {
      this.bodyCheck(d, c);
      return;
    }
    const bodied = this.bodying();
    const plan = stepAttack(this.attack, {
      carrier: c,
      onBall: this.defenders().find((p) => p.marksId === c.id) ?? null,
      defenders: this.defenders(),
      teammates: this.teammatesOf(c),
      leftOpenId: this.leftOpenId,
      bodied,
      offBalance: g.recover > 0 && d.marksId === c.id,
      shotClock: this.shotClock,
    }, this.rng, dt);
    c.desiredVel = scale(plan.move, this.topSpeed(c, true));

    if (plan.rolled) {
      d.stun = STOP.ROLL_STUN;
      g.body = false;
      this.pop('ROLLED YOU!', 'good', false);
    } else if (bodied) {
      c.desiredVel = add(scale(c.desiredVel, STOP.BODY_SLOW), scale(norm(sub(c.pos, d.pos)), STOP.BODY_PUSH));
    }
    // Lunging into a dodge stops it cold.
    if (g.lunge > 0 && this.attack.burst && dist(d.pos, c.pos) <= STOP.LUNGE_CUT_OFF) {
      this.attack.burst = null;
      c.vel = vec();
      g.lunge = 0;
      if (this.rng.chance(STOP.LUNGE_STRIP)) this.strip(d, c);
      else this.pop('CUT OFF!', 'bad', false);
      return;
    }
    if (plan.shoot) this.doShot({ kind: 'SHOT', ...pickShot(this.rng), realTime: 0, power: 1 });
    else if (plan.passTo) {
      const to = add(plan.passTo.pos, scale(plan.passTo.vel, 0.4));
      this.doPass({ kind: 'PASS', pull: scale(sub(c.pos, to), PASS.MAX_PULL_PX / PASS.MAX_THROW_YD), realTime: 0 });
      this.attack = createAttackBrain(this.rng);
      this.leftOpenId = null;
    }
  }

  /* ───────────── Previews for rendering ───────────── */

  /** Where the current pull would throw, and who would go for it. Null until the pull is long enough. */
  private passPlan(aim: PassAim): { target: Vec; receiver: Player; speed: number; pull01: number } | null {
    const c = this.carrier;
    if (!c || len(aim.pull) < PASS.MIN_PULL_PX) return null;
    const pull01 = passPull01(aim.pull);
    const target = clampToField(passAimPoint(c.pos, aim.pull), 0.5);
    const speed = passSpeed(pull01, c.ratings.accuracy);
    const receiver = pickReceiver(this.teammatesOf(c), target, dist(c.pos, target) / speed);
    return receiver ? { target, receiver, speed, pull01 } : null;
  }

  passPreview(): { points: Vec3[]; target: Vec; receiver: Player } | null {
    if (this.aim?.kind !== 'PASS') return null;
    const c = this.carrier;
    const plan = this.passPlan(this.aim);
    if (!c || !plan) return null;
    const { target, receiver, speed } = plan;
    const start = carryPos(c);
    const tr = solvePassTrajectory(start, PASS.RELEASE_Z, target, PASS.CATCH_Z, speed);
    const points: Vec3[] = [];
    const n = 16;
    for (let i = 0; i <= n; i++) points.push(trajectoryPoint(start, PASS.RELEASE_Z, tr.vel, tr.vz, (tr.time * i) / n));
    return { points, target, receiver };
  }

  shotPreview(): ShotPreview | null {
    if (this.aim?.kind !== 'SHOT') return null;
    const c = this.carrier;
    if (!c) return null;
    return {
      aim: { u: this.aim.u, h: this.aim.h },
      spread: this.currentSpread(c, this.aim.power),
      power: this.aim.power,
      type: classifyShotType(this.aim.h),
      goalieFace: { u: clamp(projectToFace(carryPos(c), this.goalie().pos), -1, 1), h: GOALIE.READY_H },
    };
  }

  /* ───────────── Simulation ───────────── */

  /** simDt is scaled by bullet time; realDt is not (used for aim timers and pauses). */
  step(simDt: number, realDt: number): void {
    this.time += simDt;
    this.realTime += realDt;
    this.updatePops(realDt);
    if (this.state === 'FACEOFF' || this.state === 'BREAK' || this.state === 'FINAL') {
      this.updateStoppage(realDt);
      return;
    }
    this.updateClock(simDt);
    // The horn: live play stops right there, but a shot in the air still counts.
    if (this.state === 'LIVE' && this.periodOver && this.ball.state !== 'SHOT') {
      this.nextPhase();
      return;
    }
    this.updateAim(realDt);
    this.slowmo = Math.max(0, this.slowmo - realDt);
    this.updateTimers(simDt);

    for (const p of this.players) p.desiredVel = vec();
    if (this.canDefend()) this.updateControl();
    // A throw from your goalie that nobody caught: you're whoever is closest.
    else if (this.controlled?.role === 'KEEPER' && this.ball.state === 'LOOSE') this.controlledId = this.nearest(this.attackers(), this.ball.pos)?.id ?? '';
    const ctrl = this.controlled;
    if (ctrl && ctrl.role !== 'KEEPER' && this.state === 'LIVE' && !this.flipped) {
      ctrl.desiredVel = scale(limit(this.moveIntent, 1), this.topSpeed(ctrl, this.carrier === ctrl));
      if (this.dodging.time > 0) ctrl.desiredVel = scale(this.dodging.dir, this.topSpeed(ctrl, true));
      // Thumb off the stick: go get a loose ball.
      else if (this.ball.state === 'LOOSE' && len(this.moveIntent) === 0) {
        ctrl.desiredVel = this.chase(ctrl);
      }
    }
    this.updateAI(simDt);
    this.updatePickup();
    if (this.canDefend()) {
      this.steerDefender();
      this.updateDefense(simDt);
    }

    const carrier = this.carrier;
    for (const p of this.players) stepPlayer(p, simDt, this.topSpeed(p, p === carrier));
    resolveCollisions(this.players.filter((p) => p.stun <= 0)); // you run right by a stumbling defender
    for (const p of this.players) {
      p.pos = clampToField(p.pos, 0);
      if (p.role === 'ATT') p.pos = pushOutOfCrease(p.pos, p.radius);
    }
    this.faceDuringAim();

    this.updateBall(simDt);
    this.recordHistory();

    if (this.state === 'LIVE') {
      this.playTime += realDt;
      this.updateOutlet(realDt);
      this.updateShotClock(simDt);
    } else if (this.state === 'CPU') this.updateCpuAttack(realDt);
    else {
      this.resultTimer -= realDt;
      if (this.resultTimer > 0) return;
      const run = this.pickup?.spot ? this.player(this.pickup.playerId) : null;
      if (run && this.pickup?.spot && !this.periodOver && this.resultTimer > -FLOW.PICKUP_MAX && dist(run.pos, this.pickup.spot) > FLOW.PICKUP_DIST) {
        this.shotResult = null; // back to the field while they get to it
        return;
      }
      this.nextPhase();
    }
  }

  /** A goalie holding the ball throws it when time's up. */
  private updateOutlet(realDt: number): void {
    if (this.carrier?.role !== 'KEEPER' || this.aim) return;
    this.outlet -= realDt;
    if (this.outlet <= 0) this.throwOut();
  }

  /** While a result shows: somebody goes to get the ball, and both teams turn upfield after a save. */
  private updatePickup(): void {
    if (this.state !== 'RESULT' || !this.pickup) return;
    const { playerId, spot } = this.pickup;
    for (const p of this.players) {
      if (p.stun > 0) continue;
      if (spot && p.id === playerId) p.desiredVel = scale(norm(sub(aroundCrease(p.pos, spot, p.radius), p.pos)), this.topSpeed(p, false));
      else if (this.pickup.flips && (p.role === 'ATT' || p.role === 'DEF')) p.desiredVel = { x: 0, y: this.topSpeed(p, false) * FLOW.BREAK_SPEED };
    }
  }

  /** Faceoffs, breaks and the final screen: nobody moves. */
  private updateStoppage(realDt: number): void {
    if (this.faceoff) {
      if (stepFaceoff(this.faceoff, realDt)) this.endFaceoff();
      return;
    }
    this.resultTimer = Math.max(0, this.resultTimer - realDt);
    if (this.state === 'BREAK' && this.resultTimer === 0) {
      this.quarter++;
      this.scoreByQuarter.push({ HOME: 0, AWAY: 0 });
      this.startPeriod();
    }
  }

  /** Your thumb steers; with it off the stick, the AI target from updateAI stands. */
  private steerDefender(): void {
    const d = this.controlled;
    if (!d) return;
    const top = this.topSpeed(d, false);
    if (this.stopping.lunge > 0) d.desiredVel = scale(this.stopping.dir, top);
    else if (len(this.moveIntent) > 0) d.desiredVel = scale(limit(this.moveIntent, 1), top);
    else if (this.ball.state !== 'LOOSE') d.desiredVel = limit(d.desiredVel, top * (this.carrier?.role === 'ATT' ? STOP.ASSIST_SPEED : 1));
    if (this.carrier && this.stopping.lunge <= 0) d.facing = norm(sub(this.carrier.pos, d.pos));
  }

  private topSpeed(p: Player, carrying: boolean): number {
    if (p.role === 'GOALIE' || p.role === 'KEEPER') return GOALIE.MOVE_SPEED;
    const s = maxSpeed(p, carrying) * (this.ball.pos.y > FLOW.OPEN_FIELD_Y ? FLOW.OPEN_FIELD_SPEED : 1);
    if (this.flipped) {
      if (p.role === 'ATT') return carrying && this.attack?.burst ? s * ATTACK.BURST_SPEED : s;
      if (p.id !== this.controlledId) return s * DEFENDER.SPEED_MULT;
      const g = this.stopping;
      return s * (g.lunge > 0 ? STOP.LUNGE_SPEED : g.recover > 0 ? CHECK.RECOVER_SPEED : g.body ? STOP.BODY_SPEED : 1);
    }
    if (p.id === this.controlledId) {
      if (this.dodging.time > 0) return s * DODGE.SPEED_MULT;
      if (this.dodging.exposed > 0) return s * DODGE.EXPOSED_SPEED;
    }
    if (p.role !== 'DEF') return s;
    // Riding you after a turnover: they sprint until they're back between you and the goal.
    const man = this.player(p.marksId);
    const behind = !!man && man.pos.y > RESTRAINING_Y && distToGoal(p.pos) > distToGoal(man.pos) - 2;
    return s * DEFENDER.SPEED_MULT * (behind ? ATTACK.CHASE_BOOST : 1);
  }

  private updateTimers(dt: number): void {
    const g = this.dodging;
    g.time = Math.max(0, g.time - dt);
    g.cooldown = Math.max(0, g.cooldown - dt);
    g.exposed = Math.max(0, g.exposed - dt);
    this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    for (const p of this.players) {
      p.stun = Math.max(0, p.stun - dt);
      p.scoopLock = Math.max(0, p.scoopLock - dt);
      if (!p.poke) p.pokeCooldown = Math.max(0, p.pokeCooldown - dt);
    }
  }

  private updatePops(realDt: number): void {
    for (const p of this.pops) p.ttl -= realDt;
    this.pops = this.pops.filter((p) => p.ttl > 0);
  }

  /** Runs during live play only. */
  private updateClock(simDt: number): void {
    if (this.state === 'LIVE') this.runClock(simDt * CLOCK.RATE);
  }

  /** Overtime has no clock: it lasts until somebody scores. */
  private runClock(seconds: number): void {
    if (this.overtime) return;
    this.clock = Math.max(0, this.clock - seconds);
    if (this.clock === 0) this.periodOver = true;
  }

  /** Never cuts off a shot already in the air. */
  private updateShotClock(simDt: number): void {
    if (this.ball.state === 'SHOT') return;
    this.shotClock = Math.max(0, this.shotClock - simDt);
    if (this.shotClock > 0) return;
    if (this.ball.state !== 'HELD' || this.flowsTo(this.flipped ? 'HOME' : 'AWAY')) this.killBall();
    this.book.turnovers++;
    this.pop('SHOT CLOCK', 'bad', true);
    this.endPlay('SHOT CLOCK', undefined, this.ball.pos);
  }

  private startCpuAttack(): void {
    const outcome = rollCpuOutcome(this.rng);
    const steps = cpuSteps(this.rng, outcome);
    this.state = 'CPU';
    this.shotResult = null;
    this.pops = [];
    this.cpu = {
      steps,
      index: 0,
      timer: CPU_ATTACK.STEP_TIME,
      clockPerStep: this.rng.range(CPU_ATTACK.MIN_CLOCK, CPU_ATTACK.MAX_CLOCK) / steps.length,
      outcome,
    };
  }

  private updateCpuAttack(realDt: number): void {
    const a = this.cpu;
    if (!a) return;
    a.timer -= realDt;
    if (a.timer <= 0) this.nextCpuStep();
  }

  /** Whether a press anywhere means tapThrough() right now, rather than playing the ball. */
  get tapsThrough(): boolean {
    return this.state !== 'LIVE' && this.state !== 'RESULT';
  }

  /** One tap: move Team B's turn along, go for the faceoff, skip a break or play again. */
  tapThrough(): void {
    if (this.state === 'CPU') this.nextCpuStep();
    else if (this.state === 'CPU_RESULT') this.resultTimer = 0;
    else if (this.state === 'FACEOFF' && this.faceoff) tapFaceoff(this.faceoff);
    else if (this.state === 'BREAK') {
      if (this.resultTimer <= CLOCK.BREAK_TIME - CLOCK.BREAK_TAP_GUARD) this.resultTimer = 0;
    } else if (this.state === 'FINAL' && this.resultTimer <= 0) this.newGame();
  }

  private nextCpuStep(): void {
    const a = this.cpu;
    if (!a) return;
    this.runClock(a.clockPerStep);
    if (a.index < a.steps.length - 1) {
      a.index++;
      a.timer = CPU_ATTACK.STEP_TIME;
      return;
    }
    if (a.outcome === 'GOAL') this.addGoal('AWAY');
    else if (a.outcome === 'SAVE') this.stats.stops++;
    this.state = 'CPU_RESULT';
    this.resultTimer = CPU_ATTACK.RESULT_TIME;
  }

  private updateAim(realDt: number): void {
    const a = this.aim;
    if (!a) return;
    if (!this.carrier || this.carrier.team !== 'HOME' || this.state !== 'LIVE') {
      this.aim = null;
      return;
    }
    a.realTime += realDt;
    if (a.kind === 'SHOT') {
      a.power = shotPower(a.realTime);
      if (a.realTime >= SHOT.MAX_AIM_REAL_TIME) this.releaseShot();
    } else if (a.realTime >= PASS.MAX_AIM_REAL_TIME) {
      this.releasePass();
    }
  }

  private faceDuringAim(): void {
    const c = this.carrier;
    if (!c || !this.aim) return;
    if (this.aim.kind === 'SHOT') {
      c.facing = norm(sub(GOAL_CENTER, c.pos));
    } else {
      const plan = this.passPlan(this.aim);
      if (plan && dist(plan.target, c.pos) > 0.01) c.facing = norm(sub(plan.target, c.pos));
    }
  }

  private recordHistory(): void {
    for (const p of this.players) this.history.push(p.id, p.pos, this.time);
    this.history.push('ball', this.ball.pos, this.time);
  }

  private nearest(list: Player[], pos: Vec): Player | null {
    let best: Player | null = null;
    let bd = Infinity;
    for (const p of list) {
      const d = dist(p.pos, pos);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /* ───────────── AI ───────────── */

  /** Flat out to a loose ball, aiming at where it will be by the time they get there. */
  private chase(p: Player): Vec {
    const top = this.topSpeed(p, false);
    const lead = Math.min(DEFENDER.LOOSE_LEAD, dist(p.pos, this.ball.pos) / top);
    const to = sub(add(this.ball.pos, scale(this.ball.vel, lead)), p.pos);
    return scale(norm(to), Math.min(top, len(to) * 8));
  }

  private updateAI(dt: number): void {
    const ball = this.ball;
    const carrier = this.carrier;
    const loose = ball.state === 'LOOSE';
    const defenders = this.defenders();

    // Home players the user isn't controlling.
    // While a pass is in the air, everyone else spaces around the player it's going to.
    const hub = ball.state === 'PASS' ? this.player(ball.pass?.receiverId ?? null) : carrier;
    const homeChaser = loose ? this.nearest(this.attackers(), ball.pos) : null;
    for (const att of this.attackers()) {
      if (att.id === this.controlledId || (this.flipped && att === carrier)) continue;
      let target: Vec = att.pos;
      if (ball.state === 'PASS' && ball.pass?.receiverId === att.id) {
        target = ball.pass.target;
      } else if (loose && (homeChaser === att || this.scramble)) {
        // Through the ball, like the defenders.
        att.desiredVel = this.chase(att);
        continue;
      } else if (this.state === 'LIVE' && hub?.role === 'KEEPER') {
        // Breaking out for the goalie's throw, each in their own lane.
        const lane = [...this.attackers()].sort((a, b) => a.pos.x - b.pos.x).indexOf(att);
        target = { x: FLOW.OUTLET_LANES[lane], y: hub.pos.y - FLOW.OUTLET_AHEAD - (lane === 1 ? 6 : 0) };
      } else if (this.state === 'LIVE' && hub && hub.role === 'ATT') {
        const brain = this.brains.get(att.id);
        const others = this.attackers().filter((p) => p !== att && p !== hub);
        const taken = others.map((p) => this.brains.get(p.id)?.spot ?? p.pos);
        const otherCutting = others.some((p) => p.cutting);
        if (brain) target = teammateTarget(brain, att, hub, defenders, this.rng, dt, { taken, otherCutting });
        target = aroundCrease(att.pos, target, att.radius);
      } else {
        att.cutting = false;
      }
      att.desiredVel = arrive(att.pos, target, this.topSpeed(att, false));
    }

    // Defenders: man-to-man with a reaction delay; the nearest one chases loose balls.
    const defChaser = loose ? this.nearest(defenders, ball.pos) : null;
    if (this.state === 'LIVE' && carrier?.role === 'ATT') this.updateSlide(carrier, dt);
    else if (!this.flipped) for (const d of defenders) d.poke = null;
    for (const d of defenders) {
      if (carrier === d || d.stun > 0) continue; // a defender holding the ball just stands (play is over)
      const react = defenderReaction(d.ratings.defense);
      const top = this.topSpeed(d, false);
      if (defChaser === d || (loose && this.scramble)) {
        // Runs through the ball, not up to it: scrambles are a real race.
        const seen = this.history.delayed('ball', react * 0.5, this.time, ball.pos);
        d.desiredVel = scale(norm(sub(add(seen, scale(ball.vel, DEFENDER.LOOSE_LEAD)), d.pos)), top);
        continue;
      }
      const lane = this.laneToJump(d, react, top);
      if (lane) {
        d.desiredVel = arrive(d.pos, lane, top);
        continue;
      }
      const man = this.player(d.marksId);
      if (!man) continue;
      const manPos = this.history.delayed(man.id, react, this.time, man.pos);
      const manVel = this.history.delayedVel(man.id, react, this.time);
      const ballPos = this.history.delayed('ball', react, this.time, ball.pos);
      // Project the delayed sighting forward by the delay: they read the run, not the cut.
      const seen = add(manPos, scale(manVel, react));
      if (carrier !== man) {
        d.desiredVel = pursue(d.pos, markTarget(seen, ballPos), manVel, top);
        d.exposure = 0;
        if (d.id !== this.controlledId) d.poke = null;
        continue;
      }
      const target = containTarget(seen, cushion(seen, len(manVel) / maxSpeed(man, true)));
      if (!this.flipped) this.updatePoke(d, man, dt); // on defense, pokes are yours to throw
      if (this.carrier !== man) continue; // knocked it loose
      const pace = !d.poke ? 1 : d.poke.phase === 'WINDUP' ? CHECK.WINDUP_SPEED : CHECK.RECOVER_SPEED;
      d.desiredVel = pursue(d.pos, target, manVel, top * pace);
      if (d.poke) d.facing = norm(sub(man.pos, d.pos));
    }

    // Goalies.
    const k = this.keeper();
    k.desiredVel = carrier === k ? vec() : arrive(k.pos, { x: GOAL_CENTER.x, y: FAR_GOAL_LINE_Y - 1.4 }, GOALIE.MOVE_SPEED);
    const g = this.goalie();
    if (ball.state === 'SHOT' || carrier === g) {
      g.desiredVel = vec();
    } else if (loose && distToGoal(ball.pos) < FIELD.CREASE_RADIUS + 1) {
      g.desiredVel = arrive(g.pos, ball.pos, GOALIE.MOVE_SPEED);
    } else {
      const seen = this.history.delayed('ball', goalieReactionDelay(g.ratings.goaltending), this.time, ball.pos);
      g.desiredVel = arrive(g.pos, goalieHome(seen), GOALIE.MOVE_SPEED);
    }
  }

  /** Help defense: once the ball carrier has beaten their defender for a beat, the nearest other one takes over. */
  private updateSlide(carrier: Player, dt: number): void {
    const beat = this.defenders().find((d) => d.marksId === carrier.id);
    if (!beat) return;
    const past = (beat.stun > 0 || isBeaten(beat.pos, carrier.pos)) && distToGoal(carrier.pos) < DEFENDER.SLIDE_RANGE;
    this.beatenFor = past ? this.beatenFor + dt : 0;
    if (this.beatenFor < DEFENDER.SLIDE_DELAY || this.slideCooldown > 0) return;
    const help = this.nearest(this.defenders().filter((d) => d !== beat && d.stun <= 0), carrier.pos);
    if (!help) return;
    // They swap men, so whoever the helper left is open until the beaten one gets there.
    const open = this.player(help.marksId);
    beat.marksId = help.marksId;
    help.marksId = carrier.id;
    this.beatenFor = 0;
    this.slideCooldown = DEFENDER.SLIDE_COOLDOWN;
    this.book.slides++;
    this.leftOpenId = open?.id ?? null;
    if (open) open.callTimer = TEAMMATE.CALL_DURATION;
  }

  private readCarrier(d: Player, c: Player): CarrierRead {
    return {
      vel: c.vel,
      speed01: len(c.vel) / maxSpeed(c, true),
      toDefender: sub(d.pos, c.pos),
      shooting: this.aim?.kind === 'SHOT',
    };
  }

  /** Patience, wind-up, poke, recovery. */
  private updatePoke(d: Player, c: Player, dt: number): void {
    const gap = dist(d.pos, c.pos);
    if (d.poke) {
      d.poke.time -= dt;
      if (d.poke.time > 0) return;
      if (d.poke.phase === 'RECOVER') {
        d.poke = null;
        return;
      }
      d.poke = { phase: 'RECOVER', time: CHECK.RECOVER };
      d.pokeCooldown = CHECK.COOLDOWN;
      if (gap > CHECK.REACH || this.dodging.time > 0) return;
      const exposed = this.dodging.exposed > 0;
      if (this.rng.chance(pokeChance(this.readCarrier(d, c), d.ratings.defense, c.ratings.stickSkill, exposed))) this.strip(d, c);
      return;
    }
    if (gap > CHECK.RANGE) {
      d.exposure = Math.max(0, d.exposure - CHECK.RATE_DECAY * dt);
      return;
    }
    if (d.pokeCooldown > 0 || this.dodging.time > 0) return;
    d.exposure += this.dodging.exposed > 0 ? d.patience : carelessRate(this.readCarrier(d, c)) * dt;
    if (d.exposure < d.patience) return;
    d.exposure = 0;
    d.patience = this.rng.range(CHECK.PATIENCE_MIN, CHECK.PATIENCE_MAX);
    d.poke = { phase: 'WINDUP', time: CHECK.WINDUP };
  }

  /** Knocks the ball loose from where it was, away from the poke, or sometimes back past the defender. */
  private strip(d: Player, c: Player): void {
    const away = norm(sub(c.pos, d.pos));
    const dir = this.rng.chance(CHECK.BOT_SIDE_SHARE) ? scale(away, -1) : away;
    const b = this.ball;
    this.toLoose();
    b.vel = scale(rotate(dir, this.rng.range(-CHECK.POP_ANGLE, CHECK.POP_ANGLE)), this.rng.range(CHECK.POP_SPEED_MIN, CHECK.POP_SPEED_MAX));
    b.vz = CHECK.POP_VZ;
    c.scoopLock = CHECK.FUMBLE_TIME;
    d.scoopLock = CHECK.POKER_FUMBLE_TIME;
    this.aim = null;
    this.book.strips++;
    this.pop('STRIPPED!', 'bad', false);
  }

  private readsOn(receiverId: string): number {
    return Math.min(PASS.READ_MAX, (this.passesTo.get(receiverId) ?? 1) - 1);
  }

  /** Where this defender can cut off a slow or predictable pass, or null to stay home. */
  private laneToJump(d: Player, react: number, top: number): Vec | null {
    const f = this.ball.pass;
    if (this.ball.state !== 'PASS' || !f || f.age < react || f.rolled.has(d.id)) return null;
    if (len(f.vel) >= PASS.JUMP_LAZY_SPEED && this.readsOn(f.receiverId) === 0) return null;
    for (let t = 0.05; t < 3; t += 0.05) {
      const p = trajectoryPoint(f.start, f.z0, f.vel, f.vz0, f.age + t);
      if (p.z < 0) return null;
      const gap = dist(d.pos, p);
      if (p.z < PASS.STICK_REACH_Z && gap <= PASS.JUMP_RANGE && gap - PASS.INTERCEPT_RADIUS <= top * t) return { x: p.x, y: p.y };
    }
    return null;
  }

  /* ───────────── Ball ───────────── */

  private updateBall(dt: number): void {
    const b = this.ball;
    switch (b.state) {
      case 'HELD': {
        const o = this.player(b.ownerId);
        if (o) {
          b.pos = carryPos(o);
          b.z = BALL.CARRY_Z;
          b.vel = { ...o.vel };
        }
        break;
      }
      case 'PASS':
        this.updatePass(dt);
        break;
      case 'SHOT':
        this.updateShot(dt);
        break;
      case 'LOOSE':
        stepLooseBall(b, dt);
        if (this.state === 'LIVE') {
          if (!isInField(b.pos)) this.handleOutOfBounds();
          else this.checkScoop();
        }
        break;
      case 'DEAD':
        stepLooseBall(b, dt);
        if (!isInField(b.pos)) b.vel = vec();
        break;
    }
    if (b.state === 'PASS' || b.state === 'SHOT') {
      b.trail.push({ x: b.pos.x, y: b.pos.y, z: b.z });
      if (b.trail.length > BALL.TRAIL_LENGTH) b.trail.shift();
    } else if (b.trail.length) {
      b.trail.shift();
    }
  }

  private giveBall(p: Player): void {
    const b = this.ball;
    b.state = 'HELD';
    b.ownerId = p.id;
    this.possession = p.team;
    this.scramble = false;
    b.pass = null;
    b.shot = null;
    b.vel = vec();
    b.vz = 0;
    b.z = BALL.CARRY_Z;
    b.pos = carryPos(p);
  }

  /** Stops the ball where it is: nobody can play it. */
  private killBall(): void {
    this.toLoose();
    this.ball.state = 'DEAD';
    this.ball.vel = vec();
    this.ball.vz = 0;
  }

  private toLoose(): void {
    const b = this.ball;
    b.state = 'LOOSE';
    b.ownerId = null;
    b.pass = null;
    b.shot = null;
  }

  /** `to` = a teammate picked by name, rather than by where it's thrown. */
  private doPass(aim: PassAim, to: Player | null = null): void {
    const passer = this.carrier;
    const plan = this.passPlan(aim);
    if (!passer || !plan) return;
    const { speed } = plan;
    const recv = to ?? plan.receiver;
    const err = this.rng.pointInCircle(passErrorRadius(passer.ratings.accuracy, plan.pull01));
    const target = clampToField(add(plan.target, err), 0.5);
    const start = carryPos(passer);
    const tr = solvePassTrajectory(start, PASS.RELEASE_Z, target, PASS.CATCH_Z, speed);
    const b = this.ball;
    b.state = 'PASS';
    b.ownerId = null;
    b.pos = { ...start };
    b.z = PASS.RELEASE_Z;
    b.vel = { ...tr.vel };
    b.vz = tr.vz;
    b.pass = {
      passerId: passer.id,
      receiverId: recv.id,
      start,
      z0: PASS.RELEASE_Z,
      vel: tr.vel,
      vz0: tr.vz,
      target,
      age: 0,
      rolled: new Set(),
      closest: Infinity,
    };
    this.passesTo.set(recv.id, (this.passesTo.get(recv.id) ?? 0) + 1);
    this.book.passes++;
  }

  private updatePass(dt: number): void {
    const b = this.ball;
    const f = b.pass;
    if (!f) return;
    f.age += dt;
    const p = trajectoryPoint(f.start, f.z0, f.vel, f.vz0, f.age);
    b.pos = { x: p.x, y: p.y };
    b.z = p.z;
    b.vel = { ...f.vel };
    b.vz = f.vz0 - BALL.GRAVITY * f.age;

    if (!isInField(b.pos)) {
      this.toLoose();
      this.handleOutOfBounds();
      return;
    }

    // Interception: one roll per defender, only when the ball is low enough to reach.
    if (f.age > PASS.RELEASE_GRACE && b.z < PASS.STICK_REACH_Z) {
      for (const d of this.defenders()) {
        const lunging = this.flipped && d.id === this.controlledId && this.stopping.lunge > 0;
        if (d.stun > 0 || (f.rolled.has(d.id) && !lunging) || dist(d.pos, b.pos) > (lunging ? STOP.LUNGE_REACH : PASS.INTERCEPT_RADIUS)) continue;
        f.rolled.add(d.id);
        const ip = lunging ? STOP.LUNGE_PICK : interceptChance(d.ratings.defense) * (1 + PASS.READ_BONUS * this.readsOn(f.receiverId));
        this.debug.lastInterceptP = ip;
        if (!this.rng.chance(ip)) continue;
        if (lunging || this.rng.chance(PASS.PICK_OFF_SHARE)) {
          this.giveBall(d);
          this.book.turnovers++;
          this.pop('PICKED OFF', 'bad', true);
          if (this.flipped || this.playDefense) {
            if (this.flipped) this.stats.steals++;
            this.turnOver(d);
            return;
          }
          this.endPlay('PICKED OFF');
        } else {
          const v = add(scale(f.vel, PASS.KNOCKDOWN_SPEED_KEEP), this.rng.pointInCircle(2));
          this.toLoose();
          b.vel = v;
          b.vz = 0;
          this.pop('KNOCKED DOWN', 'bad', false);
        }
        return;
      }
    }

    // Catch: track the closest approach while catchable; roll once the ball starts moving away.
    const r = this.player(f.receiverId);
    if (r && b.z < PASS.STICK_REACH_Z) {
      const d = dist(r.pos, b.pos);
      if (d <= f.closest) f.closest = d;
      else if (f.closest <= PASS.CATCH_RADIUS) {
        this.rollCatch(r, f.closest, len(f.vel));
        return;
      }
    }

    if (b.z <= 0) {
      if (r && f.closest <= PASS.CATCH_RADIUS) {
        this.rollCatch(r, f.closest, len(f.vel));
        return;
      }
      b.z = 0;
      this.toLoose();
      this.pop('LOOSE BALL', 'neutral', false);
    }
  }

  private rollCatch(r: Player, missBy: number, speed: number): void {
    const b = this.ball;
    const thrownOut = this.player(b.pass?.passerId ?? null)?.role === 'KEEPER';
    const p = Math.max(catchChance(missBy, speed, r.ratings.stickSkill), thrownOut ? FLOW.OUTLET_CATCH : 0);
    this.debug.lastCatchP = p;
    if (this.rng.chance(p)) {
      this.giveBall(r);
      if (!this.flipped) this.controlledId = r.id;
      r.cutting = false;
      this.book.catches++;
    } else {
      const v = add(scale(b.vel, PASS.DROP_SPEED_KEEP), this.rng.pointInCircle(1));
      this.toLoose();
      b.vel = v;
      b.vz = Math.max(0, b.vz) + 1;
      this.pop('DROPPED', 'bad', false);
    }
  }

  private currentSpread(c: Player, power: number): number {
    const pressure = this.defenders().filter((d) => dist(d.pos, c.pos) < SHOT.PRESSURE_RADIUS).length;
    const speed01 = len(c.vel) / Math.max(0.01, maxSpeed(c, true));
    return spreadRadius({ accuracy: c.ratings.accuracy, power, speed01, pressure });
  }

  private doShot(aim: ShotAim): void {
    const s = this.carrier;
    if (!s) return;
    this.book.shots++;
    const blocker = this.shotBlocker(s);
    const diving = this.flipped && blocker?.id === this.controlledId && this.stopping.lunge > 0;
    if (blocker && this.rng.chance(diving ? STOP.LUNGE_BLOCK : blockChance(blocker.ratings.defense))) {
      this.block(blocker, s);
      return;
    }
    const radius = this.currentSpread(s, aim.power);
    this.debug.lastSpread = radius;
    const aimPt: FacePoint = { u: aim.u, h: aim.h };
    const final = applySpread(aimPt, radius, this.rng);
    const type = classifyShotType(aim.h);
    const outcome = classifyOutcome(final);
    const speed = shotSpeed(aim.power, s.ratings.shotPower, type);
    s.facing = norm(sub(GOAL_CENTER, s.pos));
    const sp = carryPos(s);
    const start: Vec3 = { x: sp.x, y: sp.y, z: SHOT.RELEASE_Z };
    const path = buildShotPath(start, final, type, speed, s.pos.x < GOAL_CENTER.x ? 1 : -1);
    const g = this.goalie();
    const b = this.ball;
    b.state = 'SHOT';
    b.ownerId = null;
    b.shot = {
      shooterId: s.id,
      path,
      elapsed: 0,
      aim: aimPt,
      final,
      type,
      outcome,
      speed,
      goalieFace: this.flipped ? { u: 0, h: STOP.STICK_START_H } : { u: clamp(projectToFace(sp, g.pos), -1, 1), h: GOALIE.READY_H },
      reactAt: goalieReactionDelay(g.ratings.goaltending),
      stick: null,
      hold: this.flipped ? STOP.WATCH_TIME : 0,
    };
    this.setBody(false);
  }

  /** The defender squarely in the way of a shot, if there is one. */
  shotBlocker(shooter: Player): Player | null {
    const inWay = this.defenders().filter((d) => d.stun <= 0 && d.poke?.phase !== 'RECOVER' && inShotLane(d.pos, shooter.pos));
    return this.nearest(inWay, shooter.pos);
  }

  private block(d: Player, s: Player): void {
    const b = this.ball;
    b.pos = { ...d.pos };
    this.toLoose();
    const back = rotate(norm(sub(s.pos, d.pos)), this.rng.range(-CHECK.BLOCK_ANGLE, CHECK.BLOCK_ANGLE));
    b.vel = scale(back, CHECK.BLOCK_SPEED);
    b.vz = CHECK.POP_VZ;
    s.scoopLock = CHECK.FUMBLE_TIME;
    d.scoopLock = CHECK.POKER_FUMBLE_TIME;
    this.book.blocks++;
    this.pop('BLOCKED!', 'bad', false);
  }

  private updateShot(dt: number): void {
    const b = this.ball;
    const s = b.shot;
    if (!s) return;
    if (s.hold > 0) {
      s.hold = Math.max(0, s.hold - dt / this.timeScale());
      return;
    }
    s.elapsed += dt;
    if (this.flipped) {
      // Your save: the stick goes where your thumb sends it, and no faster than it can.
      const real = dt / this.timeScale();
      if (s.stick) s.goalieFace = stepStick(s.goalieFace, s.stick, STOP.STICK_SPEED * real);
    } else if (s.elapsed >= s.reactAt) {
      s.goalieFace = stepFacePoint(s.goalieFace, clampToFrame(s.final), dt, this.goalie().ratings.goaltending);
    }
    const t = s.elapsed / s.path.duration;
    if (t < 1) {
      const p = shotPathPoint(s.path, t);
      b.pos = { x: p.x, y: p.y };
      b.z = p.z;
      return;
    }
    this.resolveShot();
  }

  private resolveShot(): void {
    const b = this.ball;
    const s = b.shot;
    if (!s) return;
    const end = s.path.end;
    const dir = norm({ x: end.x - s.path.start.x, y: end.y - s.path.start.y });
    b.pos = { x: end.x, y: end.y };
    b.z = end.z;
    b.shot = null;

    if (s.outcome === 'WIDE') {
      b.state = 'DEAD';
      b.vel = scale(dir, s.speed * SHOT.WIDE_CARRY_SPEED_KEEP);
      b.vz = 0;
      this.book.wide++;
      this.shotResult = { kind: 'WIDE', final: s.final, goalieFace: s.goalieFace, against: this.flipped };
      this.pop('WIDE', 'neutral', true);
      // PRD §3.3: the team with the runner closest to where it goes out gets it, so backing up shots matters.
      const out = dir.y < 0 ? add(b.pos, scale(dir, b.pos.y / -dir.y)) : b.pos;
      const runner = this.nearest(this.players.filter((p) => p.role === 'ATT' || p.role === 'DEF'), out);
      this.endPlay('WIDE', runner?.team, out);
      return;
    }

    if (s.outcome === 'POST') {
      const back = rotate(scale(dir, -1), this.rng.range(-SHOT.POST_REBOUND_SPREAD, SHOT.POST_REBOUND_SPREAD));
      this.toLoose();
      b.vel = scale(back, SHOT.POST_REBOUND_SPEED);
      b.vz = SHOT.POST_REBOUND_VZ;
      b.pos = add(b.pos, scale(back, 0.3));
      this.book.posts++;
      this.shotClock = this.flipped ? CLOCK.DEFENSE_SHOT_CLOCK : CLOCK.SHOT_CLOCK;
      this.pop('CLANK!', 'warn', true);
      return;
    }

    const g = this.goalie();
    const shot = clampToFrame(s.final);
    const p = this.flipped ? stickSaveChance(s.goalieFace, shot) : saveChance({ face: s.goalieFace, shot, type: s.type, goaltending: g.ratings.goaltending });
    this.debug.lastSaveP = p;
    if (this.rng.chance(p)) {
      this.giveBall(g);
      this.book.saves++;
      if (this.flipped) this.stats.stops++;
      // Drawn with the stick on the ball, since that's what the save roll decided.
      this.shotResult = { kind: 'SAVE', final: s.final, goalieFace: shot, against: this.flipped };
      this.pop('SAVE!', 'bad', true);
      this.endPlay('SAVE');
    } else {
      b.state = 'DEAD';
      b.pos = { x: end.x, y: GOAL_LINE_Y - FIELD.GOAL_DEPTH * 0.6 };
      b.z = Math.min(end.z, 0.6);
      b.vel = vec();
      b.vz = 0;
      this.book.goals++;
      this.addGoal(this.flipped ? 'AWAY' : 'HOME');
      this.shotResult = { kind: 'GOAL', final: s.final, goalieFace: beatenFace(s.goalieFace, s.final), against: this.flipped };
      this.pop('GOAL!', 'good', true);
      this.endPlay('GOAL');
    }
  }

  private checkScoop(): void {
    const b = this.ball;
    if (b.z > BALL.SCOOP_MAX_Z) return;
    let best: Player | null = null;
    let bd = BALL.SCOOP_RADIUS;
    for (const p of this.players) {
      if (p.stun > 0 || p.scoopLock > 0 || p.role === 'KEEPER') continue;
      const d = dist(p.pos, b.pos);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) return;
    const offFaceoff = this.scramble;
    this.giveBall(best);
    if (offFaceoff) {
      if (best.team === 'HOME') {
        this.controlledId = best.id;
        this.stats.faceoffsWon++;
        this.shotClock = CLOCK.SHOT_CLOCK;
        this.pop('OUR BALL', 'good', false);
      } else if (this.playDefense) this.turnOver(best);
      else this.startTheirBall();
      return;
    }
    if (this.flipped) {
      if (best.role === 'ATT') {
        this.attack = createAttackBrain(this.rng);
        this.pop('THEY GOT IT', 'good', false);
      } else {
        this.book.turnovers++;
        this.pop('GROUND BALL!', 'bad', true);
        if (best.role === 'DEF') this.stats.steals++;
        this.turnOver(best);
      }
      return;
    }
    if (best.team === 'HOME') {
      this.controlledId = best.id;
      this.pop('SCOOP!', 'good', false);
    } else {
      this.stats.turnovers++;
      this.pop('TURNOVER', 'bad', true);
      if (this.playDefense) this.turnOver(best);
      else this.endPlay('TURNOVER');
    }
  }

  /** PRD §3.3: the team with a player closest to where the ball left gets it. */
  private handleOutOfBounds(): void {
    const b = this.ball;
    const exit = clampToField(b.pos, 0);
    const best = this.nearest(this.players.filter((p) => p.role !== 'KEEPER'), exit);
    if (best?.role === 'ATT') {
      if (this.scramble && best.team === 'HOME') this.stats.faceoffsWon++;
      this.killBall();
      this.pop(this.flipped ? 'OUT - THEIR BALL' : 'OUT - OUR BALL', 'good', false);
      this.endPlay('OUT', best.team, exit);
    } else {
      b.state = 'DEAD';
      b.ownerId = null;
      b.vel = vec();
      b.vz = 0;
      if (!this.scramble) this.book.turnovers++;
      this.pop(this.flipped ? 'OUT - OUR BALL' : 'OUT - TURNOVER', 'bad', true);
      this.endPlay('OUT', undefined, exit);
    }
  }

  /** `dead` = where the ball went out or was left, for the next team to pick up. */
  private endPlay(kind: ResultKind, next: Team = this.flipped ? 'HOME' : 'AWAY', dead: Vec | null = null): void {
    this.state = 'RESULT';
    this.possession = next;
    this.resultTimer = TIME.RESULT_PAUSE;
    this.lastResult = kind;
    this.aim = null;
    for (const p of this.players) p.cutting = false;
    this.pickup = null;
    if (kind === 'GOAL' || !this.flowsTo(next)) return;
    const flips = next !== (this.flipped ? 'AWAY' : 'HOME');
    if (kind === 'SAVE') this.pickup = { playerId: this.goalie().id, spot: null, flips };
    else if (dead) {
      const spot = clampToField(dead, BALL.OUT_OF_BOUNDS_INSET);
      const runner = this.nearest(flips ? this.defenders() : this.attackers(), spot);
      if (runner) this.pickup = { playerId: runner.id, spot: pushOutOfCrease(spot, runner.radius), flips };
    }
    if (this.pickup) this.resultTimer = FLOW.RESULT_TIME;
  }

  /** Tones are from the attacking team's side, so on defense good and bad swap. */
  private pop(text: string, side: Tone, big: boolean): void {
    const tone = !this.flipped ? side : side === 'good' ? 'bad' : side === 'bad' ? 'good' : side;
    const life = HUD.POP_TIME;
    this.pops.push({ text, color: TONE_COLOR[tone], ttl: life, life, big });
  }
}
