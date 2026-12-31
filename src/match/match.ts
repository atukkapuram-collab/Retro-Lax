/**
 * The on-field prototype, with no canvas code, so it can be unit-tested headless.
 *
 * Team A is played live. When Team B gets the ball: CPU (simulated attack) → CPU_RESULT → your ball.
 *
 * Flow: LIVE (you carry the ball; aiming a pass or shot slows time) → a terminal result
 * (GOAL / SAVE / WIDE / PICKED OFF / TURNOVER / OUT) → RESULT pause → the other team's ball.
 * Posts, drops and knock-downs keep the play LIVE as loose balls.
 */
import { BALL, CLOCK, CPU_ATTACK, DEFENDER, DIFFICULTY, FIELD, GOALIE, HUD, PASS, PROTOTYPE, SHOT, TIME } from '../data/balance';
import { PALETTE } from '../data/palette';
import { Rng } from '../core/rng';
import { add, clamp, dist, len, limit, norm, rotate, scale, sub, vec, type Vec, type Vec3 } from '../core/vec';
import { createBall, createPlayers, type Ball, type FacePoint, type Player, type ShotType, type Team } from './entities';
import { GOAL_CENTER, GOAL_LINE_Y, aroundCrease, clampToField, distToGoal, inShootingRange, isInField, pushOutOfCrease } from './field';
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
import { PositionHistory, defenderReaction, defenderTarget, pursue } from './ai/defender';
import { goalieHome, goalieReactionDelay, saveChance, stepFacePoint } from './ai/goalie';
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
  passes: number;
  catches: number;
}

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
}

export class Match {
  readonly rng: Rng;
  players: Player[] = [];
  ball: Ball = createBall();
  time = 0;
  state: 'LIVE' | 'RESULT' | 'CPU' | 'CPU_RESULT' = 'LIVE';
  resultTimer = 0;
  lastResult: ResultKind | null = null;
  shotResult: ShotResult | null = null;
  controlledId = '';
  aim: Aim | null = null;
  /** Joystick / keyboard direction, length 0..1. */
  moveIntent: Vec = vec();
  stats: Stats = { goals: 0, shots: 0, saves: 0, wide: 0, posts: 0, turnovers: 0, passes: 0, catches: 0 };
  score: Record<Team, number> = { HOME: 0, AWAY: 0 };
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

  private history = new PositionHistory(1.5);
  private brains = new Map<string, TeammateBrain>();

  constructor(seed: number = PROTOTYPE.SEED) {
    this.rng = new Rng(seed);
    this.resetPlay();
  }

  /* ───────────── Setup ───────────── */

  resetPlay(): void {
    const j = PROTOTYPE.START_JITTER;
    this.players = createPlayers(PROTOTYPE.PLAYERS, () => this.rng.range(-j, j));
    this.ball = createBall();
    const starterId = PROTOTYPE.PLAYERS.find((p) => p.hasBall)?.id;
    const carrier = this.players.find((p) => p.id === starterId) ?? this.players[0];
    carrier.facing = norm(sub(GOAL_CENTER, carrier.pos));
    this.giveBall(carrier);
    this.controlledId = carrier.id;
    this.state = 'LIVE';
    this.resultTimer = 0;
    this.lastResult = null;
    this.shotResult = null;
    this.cpu = null;
    this.playTime = 0;
    this.shotClock = CLOCK.SHOT_CLOCK;
    this.aim = null;
    this.history.clear();
    this.brains.clear();
    for (const p of this.homeAttackers()) this.brains.set(p.id, createTeammateBrain(this.rng, p.pos));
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

  homeAttackers(): Player[] {
    return this.players.filter((p) => p.team === 'HOME');
  }

  defenders(): Player[] {
    return this.players.filter((p) => p.role === 'DEF');
  }

  goalie(): Player {
    const g = this.players.find((p) => p.role === 'GOALIE');
    if (!g) throw new Error('no goalie');
    return g;
  }

  teammatesOf(p: Player): Player[] {
    return this.homeAttackers().filter((a) => a.id !== p.id);
  }

  canPass(): boolean {
    const c = this.carrier;
    return this.state === 'LIVE' && !this.aim && !!c && c.team === 'HOME';
  }

  canShoot(): boolean {
    const c = this.carrier;
    return this.canPass() && !!c && inShootingRange(c.pos);
  }

  timeScale(): number {
    if (!this.aim) return 1;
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
    this.updatePops(realDt);
    this.updateClock(simDt);
    this.updateAim(realDt);

    for (const p of this.players) p.desiredVel = vec();
    const ctrl = this.controlled;
    if (ctrl && this.state === 'LIVE') {
      ctrl.desiredVel = scale(limit(this.moveIntent, 1), maxSpeed(ctrl, this.carrier === ctrl));
    }
    this.updateAI(simDt);

    const carrier = this.carrier;
    for (const p of this.players) stepPlayer(p, simDt, this.topSpeed(p, p === carrier));
    resolveCollisions(this.players);
    for (const p of this.players) {
      p.pos = clampToField(p.pos, 0);
      if (p.role === 'ATT') p.pos = pushOutOfCrease(p.pos, p.radius);
    }
    this.faceDuringAim();

    this.updateBall(simDt);
    this.recordHistory();

    if (this.state === 'LIVE') {
      this.playTime += realDt;
      this.updateShotClock(simDt);
    } else if (this.state === 'CPU') this.updateCpuAttack(realDt);
    else {
      this.resultTimer -= realDt;
      if (this.resultTimer > 0) return;
      if (this.state === 'RESULT' && this.possession === 'AWAY') this.startCpuAttack();
      else {
        this.resetPlay();
        this.pop('OUR BALL', 'good', false);
      }
    }
  }

  private topSpeed(p: Player, carrying: boolean): number {
    if (p.role === 'GOALIE') return GOALIE.MOVE_SPEED;
    const s = maxSpeed(p, carrying);
    return p.role === 'DEF' ? s * DEFENDER.SPEED_MULT : s;
  }

  private updatePops(realDt: number): void {
    for (const p of this.pops) p.ttl -= realDt;
    this.pops = this.pops.filter((p) => p.ttl > 0);
  }

  /** Runs during live play only. The last quarter stops at 0:00: how a game ends isn't decided yet. */
  private updateClock(simDt: number): void {
    if (this.state === 'LIVE') this.runClock(simDt * CLOCK.RATE);
  }

  private runClock(seconds: number): void {
    if (this.clock <= 0) return;
    this.clock = Math.max(0, this.clock - seconds);
    if (this.clock > 0 || this.quarter >= CLOCK.QUARTERS) return;
    this.quarter++;
    this.clock = CLOCK.QUARTER_SECONDS;
  }

  /** Never cuts off a shot already in the air. */
  private updateShotClock(simDt: number): void {
    if (this.ball.state === 'SHOT') return;
    this.shotClock = Math.max(0, this.shotClock - simDt);
    if (this.shotClock > 0) return;
    if (this.ball.state !== 'HELD') this.killBall();
    this.stats.turnovers++;
    this.pop('SHOT CLOCK', 'bad', true);
    this.endPlay('SHOT CLOCK');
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

  /** A tap during Team B's turn: on to the next action, or past the outcome to your ball. */
  tapThrough(): void {
    if (this.state === 'CPU') this.nextCpuStep();
    else if (this.state === 'CPU_RESULT') this.resultTimer = 0;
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
    if (a.outcome === 'GOAL') this.score.AWAY++;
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

  private updateAI(dt: number): void {
    const ball = this.ball;
    const carrier = this.carrier;
    const loose = ball.state === 'LOOSE';
    const defenders = this.defenders();

    // Home players the user isn't controlling.
    // While a pass is in the air, everyone else spaces around the player it's going to.
    const hub = ball.state === 'PASS' ? this.player(ball.pass?.receiverId ?? null) : carrier;
    const homeChaser = loose ? this.nearest(this.homeAttackers(), ball.pos) : null;
    for (const att of this.homeAttackers()) {
      if (att.id === this.controlledId) continue;
      let target: Vec = att.pos;
      if (ball.state === 'PASS' && ball.pass?.receiverId === att.id) {
        target = ball.pass.target;
      } else if (loose && homeChaser === att) {
        target = ball.pos;
      } else if (this.state === 'LIVE' && hub && hub.team === 'HOME') {
        const brain = this.brains.get(att.id);
        const others = this.homeAttackers().filter((p) => p !== att && p !== hub);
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
    for (const d of defenders) {
      if (carrier === d) continue; // a defender holding the ball just stands (play is over)
      const react = defenderReaction(d.ratings.defense);
      const top = this.topSpeed(d, false);
      if (defChaser === d) {
        d.desiredVel = arrive(d.pos, this.history.delayed('ball', react * 0.5, this.time, ball.pos), top);
        continue;
      }
      const man = this.player(d.marksId);
      if (!man) continue;
      const manPos = this.history.delayed(man.id, react, this.time, man.pos);
      const manVel = this.history.delayedVel(man.id, react, this.time);
      const ballPos = this.history.delayed('ball', react, this.time, ball.pos);
      // Project the delayed sighting forward by the delay: they read the run, not the cut.
      const seen = add(manPos, scale(manVel, react));
      const target = defenderTarget(seen, carrier === man, ballPos);
      d.desiredVel = pursue(d.pos, target, manVel, top);
    }

    // Goalie.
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

  private doPass(aim: PassAim): void {
    const passer = this.carrier;
    const plan = this.passPlan(aim);
    if (!passer || !plan) return;
    const { receiver: recv, speed } = plan;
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
    this.stats.passes++;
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
        if (f.rolled.has(d.id) || dist(d.pos, b.pos) > PASS.INTERCEPT_RADIUS) continue;
        f.rolled.add(d.id);
        const ip = interceptChance(d.ratings.defense);
        this.debug.lastInterceptP = ip;
        if (!this.rng.chance(ip)) continue;
        if (this.rng.chance(PASS.PICK_OFF_SHARE)) {
          this.giveBall(d);
          this.stats.turnovers++;
          this.pop('PICKED OFF', 'bad', true);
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
    const p = catchChance(missBy, speed, r.ratings.stickSkill);
    this.debug.lastCatchP = p;
    if (this.rng.chance(p)) {
      this.giveBall(r);
      this.controlledId = r.id;
      r.cutting = false;
      this.stats.catches++;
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
      goalieFace: { u: clamp(projectToFace(sp, g.pos), -1, 1), h: GOALIE.READY_H },
      reactAt: goalieReactionDelay(g.ratings.goaltending),
    };
    this.stats.shots++;
  }

  private updateShot(dt: number): void {
    const b = this.ball;
    const s = b.shot;
    if (!s) return;
    s.elapsed += dt;
    if (s.elapsed >= s.reactAt) {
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
      this.stats.wide++;
      this.shotResult = { kind: 'WIDE', final: s.final, goalieFace: s.goalieFace };
      this.pop('WIDE', 'neutral', true);
      // PRD §3.3: the team with the runner closest to where it goes out gets it, so backing up shots matters.
      const out = dir.y < 0 ? add(b.pos, scale(dir, b.pos.y / -dir.y)) : b.pos;
      const runner = this.nearest(this.players.filter((p) => p.role !== 'GOALIE'), out);
      this.endPlay('WIDE', runner?.team ?? 'AWAY');
      return;
    }

    if (s.outcome === 'POST') {
      const back = rotate(scale(dir, -1), this.rng.range(-SHOT.POST_REBOUND_SPREAD, SHOT.POST_REBOUND_SPREAD));
      this.toLoose();
      b.vel = scale(back, SHOT.POST_REBOUND_SPEED);
      b.vz = SHOT.POST_REBOUND_VZ;
      b.pos = add(b.pos, scale(back, 0.3));
      this.stats.posts++;
      this.shotClock = CLOCK.SHOT_CLOCK;
      this.pop('CLANK!', 'warn', true);
      return;
    }

    const g = this.goalie();
    const p = saveChance({ face: s.goalieFace, shot: clampToFrame(s.final), type: s.type, goaltending: g.ratings.goaltending });
    this.debug.lastSaveP = p;
    if (this.rng.chance(p)) {
      this.giveBall(g);
      this.stats.saves++;
      // Drawn with the stick on the ball, since that's what the save roll decided.
      this.shotResult = { kind: 'SAVE', final: s.final, goalieFace: clampToFrame(s.final) };
      this.pop('SAVE!', 'bad', true);
      this.endPlay('SAVE');
    } else {
      b.state = 'DEAD';
      b.pos = { x: end.x, y: GOAL_LINE_Y - FIELD.GOAL_DEPTH * 0.6 };
      b.z = Math.min(end.z, 0.6);
      b.vel = vec();
      b.vz = 0;
      this.stats.goals++;
      this.score.HOME++;
      this.shotResult = { kind: 'GOAL', final: s.final, goalieFace: beatenFace(s.goalieFace, s.final) };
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
      const d = dist(p.pos, b.pos);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) return;
    this.giveBall(best);
    if (best.team === 'HOME') {
      this.controlledId = best.id;
      this.pop('SCOOP!', 'good', false);
    } else {
      this.stats.turnovers++;
      this.pop('TURNOVER', 'bad', true);
      this.endPlay('TURNOVER');
    }
  }

  /** PRD §3.3: the team with a player closest to where the ball left gets it. */
  private handleOutOfBounds(): void {
    const b = this.ball;
    const exit = clampToField(b.pos, 0);
    const best = this.nearest(this.players, exit);
    if (best && best.team === 'HOME') {
      let spot = clampToField(exit, BALL.OUT_OF_BOUNDS_INSET);
      spot = pushOutOfCrease(spot, best.radius);
      best.pos = spot;
      best.vel = vec();
      best.facing = norm(sub(GOAL_CENTER, spot));
      this.giveBall(best);
      this.controlledId = best.id;
      this.pop('OUT - OUR BALL', 'good', false);
    } else {
      b.state = 'DEAD';
      b.ownerId = null;
      b.vel = vec();
      b.vz = 0;
      this.stats.turnovers++;
      this.pop('OUT - TURNOVER', 'bad', true);
      this.endPlay('OUT');
    }
  }

  private endPlay(kind: ResultKind, next: Team = 'AWAY'): void {
    this.state = 'RESULT';
    this.possession = next;
    this.resultTimer = TIME.RESULT_PAUSE;
    this.lastResult = kind;
    this.aim = null;
    for (const p of this.players) p.cutting = false;
  }

  private pop(text: string, tone: Tone, big: boolean): void {
    const life = HUD.POP_TIME;
    this.pops.push({ text, color: TONE_COLOR[tone], ttl: life, life, big });
  }
}
