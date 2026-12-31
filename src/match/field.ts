import { FIELD } from '../data/balance';
import { add, clamp, clamp01, dist, norm, rotate, scale, sub, type Vec } from '../core/vec';

/** The attacked goal is at the small-y end of the field (drawn on the right of the screen). */
export const GOAL_LINE_Y = FIELD.GOAL_LINE_FROM_END;
export const GOAL_CENTER: Vec = { x: FIELD.WIDTH / 2, y: GOAL_LINE_Y };
export const GOAL_HALF_WIDTH = FIELD.GOAL_WIDTH / 2;
export const RESTRAINING_Y = GOAL_LINE_Y + FIELD.RESTRAINING_FROM_GOAL_LINE;
export const MIDFIELD_Y = FIELD.LENGTH / 2;
/** The far (defensive) end, drawn for scenery. */
export const FAR_GOAL_LINE_Y = FIELD.LENGTH - FIELD.GOAL_LINE_FROM_END;
export const FAR_RESTRAINING_Y = FAR_GOAL_LINE_Y - FIELD.RESTRAINING_FROM_GOAL_LINE;

export const distToGoal = (p: Vec): number => dist(p, GOAL_CENTER);

/** Inside the shooting arc and in front of the goal line. */
export function inShootingRange(p: Vec): boolean {
  return p.y > GOAL_LINE_Y && distToGoal(p) <= FIELD.SHOOTING_RANGE;
}

export function isInField(p: Vec): boolean {
  return p.x >= 0 && p.x <= FIELD.WIDTH && p.y >= 0 && p.y <= FIELD.LENGTH;
}

export function clampToField(p: Vec, inset = 0): Vec {
  return { x: clamp(p.x, inset, FIELD.WIDTH - inset), y: clamp(p.y, inset, FIELD.LENGTH - inset) };
}

/** Keep a body of `radius` outside the crease. */
export function pushOutOfCrease(p: Vec, radius: number): Vec {
  const min = FIELD.CREASE_RADIUS + radius;
  const d = distToGoal(p);
  if (d >= min) return p;
  const dir = d > 1e-6 ? norm(sub(p, GOAL_CENTER)) : { x: 0, y: 1 };
  return add(GOAL_CENTER, scale(dir, min));
}

/** Where to run next to reach `to` without getting stuck on the crease. */
export function aroundCrease(from: Vec, to: Vec, radius: number): Vec {
  const r = FIELD.CREASE_RADIUS + radius;
  const path = sub(to, from);
  const len2 = path.x * path.x + path.y * path.y;
  if (len2 < 1e-6) return to;
  const c = sub(GOAL_CENTER, from);
  const nearest = add(from, scale(path, clamp01((c.x * path.x + c.y * path.y) / len2)));
  if (distToGoal(nearest) >= r || distToGoal(to) < r) return to;
  // Head for a point a bit further round the circle, on the side the target is closer to.
  const a = sub(from, GOAL_CENTER);
  const b = sub(to, GOAL_CENTER);
  const side = a.x * b.y - a.y * b.x >= 0 ? 1 : -1;
  return add(GOAL_CENTER, scale(rotate(norm(a), side * 0.7), r + 1.2));
}
