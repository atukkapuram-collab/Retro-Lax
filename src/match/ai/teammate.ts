/**
 * Teammate AI (PRD §3.5, M1 subset): drift between open spots, cut to the goal every few
 * seconds (highlighted), keep spacing from the carrier and call for the ball when open.
 */
import { TEAMMATE } from '../../data/balance';
import type { Rng } from '../../core/rng';
import { add, dist, len, norm, scale, sub, type Vec } from '../../core/vec';
import type { Player } from '../entities';
import { GOAL_CENTER, GOAL_LINE_Y } from '../field';

export interface TeammateBrain {
  spot: Vec;
  repositionTimer: number;
  cutTimer: number;
  cutTimeLeft: number;
  cutTarget: Vec;
  callCooldown: number;
}

export function createTeammateBrain(rng: Rng, start: Vec): TeammateBrain {
  return {
    spot: { ...start },
    repositionTimer: rng.range(TEAMMATE.REPOSITION_MIN, TEAMMATE.REPOSITION_MAX),
    cutTimer: rng.range(TEAMMATE.CUT_INTERVAL_MIN, TEAMMATE.CUT_INTERVAL_MAX),
    cutTimeLeft: 0,
    cutTarget: { ...start },
    callCooldown: 1,
  };
}

/** `taken` = spots the other teammates are using. */
export function chooseSpot(rng: Rng, carrierPos: Vec, current: Vec, taken: Vec[] = []): Vec {
  const options = TEAMMATE.SPOTS.filter(
    (s) => dist(s, carrierPos) >= TEAMMATE.SPACING * 1.5 && dist(s, current) > 1 && taken.every((t) => dist(s, t) >= TEAMMATE.SPACING),
  );
  return options.length ? { ...rng.pick(options) } : { ...current };
}

export interface TeamContext {
  /** Spots the other off-ball teammates are using. */
  taken: Vec[];
  /** Someone else is already cutting: only one cuts at a time. */
  otherCutting: boolean;
}

/** Updates the brain and returns where the teammate wants to be. */
export function teammateTarget(
  brain: TeammateBrain,
  self: Player,
  carrier: Player,
  defenders: Player[],
  rng: Rng,
  dt: number,
  team: TeamContext = { taken: [], otherCutting: false },
): Vec {
  brain.callCooldown -= dt;
  if (self.callTimer > 0) self.callTimer = Math.max(0, self.callTimer - dt);

  if (self.cutting) {
    brain.cutTimeLeft -= dt;
    if (brain.cutTimeLeft <= 0) {
      self.cutting = false;
      brain.cutTimer = rng.range(TEAMMATE.CUT_INTERVAL_MIN, TEAMMATE.CUT_INTERVAL_MAX);
      brain.spot = chooseSpot(rng, carrier.pos, brain.spot, team.taken);
    }
  } else {
    brain.cutTimer -= dt;
    if (brain.cutTimer <= 0 && !team.otherCutting) {
      self.cutting = true;
      brain.cutTimeLeft = TEAMMATE.CUT_DURATION;
      brain.cutTarget = {
        x: GOAL_CENTER.x + rng.range(-TEAMMATE.CUT_X_SPREAD, TEAMMATE.CUT_X_SPREAD),
        y: GOAL_LINE_Y + TEAMMATE.CUT_Y_FROM_GOAL_LINE + rng.range(0, 2),
      };
    }
  }

  brain.repositionTimer -= dt;
  if (!self.cutting && (brain.repositionTimer <= 0 || dist(brain.spot, carrier.pos) < TEAMMATE.SPACING)) {
    brain.spot = chooseSpot(rng, carrier.pos, brain.spot, team.taken);
    brain.repositionTimer = rng.range(TEAMMATE.REPOSITION_MIN, TEAMMATE.REPOSITION_MAX);
  }

  let target = self.cutting ? brain.cutTarget : brain.spot;

  // Spacing: never settle on top of the carrier.
  const away = sub(target, carrier.pos);
  if (len(away) < TEAMMATE.SPACING) {
    const dir = len(away) > 1e-6 ? norm(away) : { x: 1, y: 0 };
    target = add(carrier.pos, scale(dir, TEAMMATE.SPACING));
  }

  // Call for the ball when open.
  let nearest = Infinity;
  for (const d of defenders) nearest = Math.min(nearest, dist(d.pos, self.pos));
  if (nearest > TEAMMATE.OPEN_DIST && brain.callCooldown <= 0) {
    self.callTimer = TEAMMATE.CALL_DURATION;
    brain.callCooldown = TEAMMATE.CALL_COOLDOWN;
  }

  return target;
}
