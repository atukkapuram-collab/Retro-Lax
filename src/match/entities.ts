import { DEFENDER, MOVEMENT } from '../data/balance';
import { vec, type Vec, type Vec3 } from '../core/vec';

export interface Ratings {
  speed: number;
  stickSkill: number;
  shotPower: number;
  accuracy: number;
  defense: number;
  goaltending: number;
  faceoff: number;
  stamina: number;
}

export type Team = 'HOME' | 'AWAY';
/** GOALIE guards the goal being attacked. KEEPER is the attacking team's own goalie, at the far end. */
export type Role = 'ATT' | 'DEF' | 'GOALIE' | 'KEEPER';

export interface Player {
  id: string;
  name: string;
  team: Team;
  role: Role;
  ratings: Ratings;
  pos: Vec;
  vel: Vec;
  /** What this player wants to do this tick (set by input or AI, applied by physics). */
  desiredVel: Vec;
  facing: Vec;
  radius: number;
  /** Collision weight: heavier bodies get pushed less. */
  mass: number;
  /** Defenders: which attacker they mark. */
  marksId: string | null;
  /** Defenders: the poke in progress. Winding up is the warning; recovering is when they're slow. */
  poke: { phase: 'WINDUP' | 'RECOVER'; time: number } | null;
  pokeCooldown: number;
  /** Defenders: how tempted they are to poke, and where they give in. */
  exposure: number;
  patience: number;
  /** Seconds left stumbling after getting dodged. */
  stun: number;
  /** Seconds before this player can scoop a loose ball. */
  scoopLock: number;
  /** Teammates: seconds left on the "!" call-for-ball icon. */
  callTimer: number;
  /** Teammates: currently cutting to the goal (drawn highlighted). */
  cutting: boolean;
}

export type BallState = 'HELD' | 'PASS' | 'SHOT' | 'LOOSE' | 'DEAD';
export type ShotType = 'OVERHAND' | 'SIDEARM' | 'BOUNCE';
export type ShotOutcome = 'ON_FRAME' | 'POST' | 'WIDE';

/** A point on the goal face: u = -1..1 post to post, h = 0..1 turf to crossbar. */
export interface FacePoint {
  u: number;
  h: number;
}

export interface PassFlight {
  passerId: string;
  receiverId: string;
  start: Vec;
  z0: number;
  vel: Vec;
  vz0: number;
  target: Vec;
  age: number;
  /** Defenders that already had their one interception roll. */
  rolled: Set<string>;
  /** Closest the ball has come to the receiver while catchable. */
  closest: number;
}

export interface ShotPath {
  start: Vec3;
  bounce: Vec3 | null;
  end: Vec3;
  /** Fraction of the path before the bounce (1 if no bounce). */
  split: number;
  duration: number;
  curve: number;
  arc: number;
}

export interface ShotFlight {
  shooterId: string;
  path: ShotPath;
  elapsed: number;
  aim: FacePoint;
  final: FacePoint;
  type: ShotType;
  outcome: ShotOutcome;
  speed: number;
  goalieFace: FacePoint;
  reactAt: number;
  /** On a Team B shot: where your thumb is sending the goalie's stick. Null until you move. */
  stick: FacePoint | null;
  /** On a Team B shot: real seconds until it leaves their stick, while you watch from the goal. */
  hold: number;
  /** Which way the landing ring starts off center (length 0..1), so it can't be read all at once. */
  blur: Vec;
}

export interface Ball {
  pos: Vec;
  z: number;
  vel: Vec;
  vz: number;
  state: BallState;
  ownerId: string | null;
  pass: PassFlight | null;
  shot: ShotFlight | null;
  trail: Vec3[];
}

export interface PrototypePlayer {
  id: string;
  name: string;
  team: Team;
  role: Role;
  x: number;
  y: number;
  hasBall?: boolean;
  marks?: string;
  ratings: Ratings;
}

export function createPlayers(defs: readonly PrototypePlayer[], jitter: () => number): Player[] {
  return defs.map((d) => {
    const goalie = d.role === 'GOALIE' || d.role === 'KEEPER';
    const fixed = d.hasBall || goalie;
    return {
      id: d.id,
      name: d.name,
      team: d.team,
      role: d.role,
      ratings: { ...d.ratings },
      pos: { x: d.x + (fixed ? 0 : jitter()), y: d.y + (fixed ? 0 : jitter()) },
      vel: vec(),
      desiredVel: vec(),
      facing: d.team === 'HOME' ? { x: 0, y: -1 } : { x: 0, y: 1 },
      radius: goalie ? MOVEMENT.GOALIE_RADIUS : MOVEMENT.PLAYER_RADIUS,
      mass: goalie ? MOVEMENT.GOALIE_MASS : d.role === 'DEF' ? DEFENDER.BODY_MASS : 1,
      marksId: d.marks ?? null,
      poke: null,
      pokeCooldown: 0,
      exposure: 0,
      patience: 1,
      stun: 0,
      scoopLock: 0,
      callTimer: 0,
      cutting: false,
    };
  });
}

export function createBall(): Ball {
  return { pos: vec(), z: 0, vel: vec(), vz: 0, state: 'LOOSE', ownerId: null, pass: null, shot: null, trail: [] };
}
