/**
 * Retro Lax — the one tuning file. Every gameplay number lives here.
 *
 * Units, unless a name says otherwise:
 *   distance = yards, time = seconds, speed = yards/second,
 *   "PX" = internal canvas pixels (the canvas is 320×180, landscape).
 * Ratings run 1–10. Code turns them into 0..1 with rating01(r) = (r - 1) / 9,
 * then blends between an "_AT_1" and an "_AT_10" value.
 *
 * Goal-face coordinates (used for aiming): u = -1..1 across the mouth (left post → right post),
 * h = 0..1 from the turf to the crossbar.
 */
import type { PrototypePlayer } from '../match/entities';

/* ───────────────────────────── Display ───────────────────────────── */
export const DISPLAY = {
  WIDTH: 320, // internal canvas width (px)
  HEIGHT: 180, // internal canvas height (px)
  PIXELS_PER_YARD: 4, // world zoom. 3 = see more field, 5 = bigger players
  Z_SCREEN_FACTOR: 0.75, // how far up the screen 1 yd of ball height is drawn (fake 3/4 tilt)
};

/* ───────────────────────────── Time ───────────────────────────── */
export const TIME = {
  FIXED_HZ: 60, // simulation rate
  MAX_STEPS_PER_FRAME: 5, // catch-up cap so a slow frame doesn't spiral
  BULLET_SCALE_PASS: 0.4, // game speed while aiming a pass (PRD: 40%)
  BULLET_SCALE_SHOT: 0.6, // game speed while aiming a shot (1 = no slow-mo)
  RESULT_PAUSE: 1.6, // real seconds the result shows before the play resets
};

/* ───────────────────────────── Game clock (PRD §3.1) ───────────────────────────── */
export const CLOCK = {
  QUARTERS: 4,
  QUARTER_SECONDS: 180, // game-clock length of a quarter
  RATE: 1.5, // game-clock seconds per second of live play (slow-mo slows the clock too)
  SHOT_CLOCK: 20, // seconds of live play to get a shot off
  SHOT_CLOCK_WARN: 5, // turns red at this many seconds
};

/* ───────────────────────────── Simulated Team B attack (until you can play defense) ───────────────────────────── */
export const CPU_ATTACK = {
  STEP_TIME: 0.9, // real seconds each action shows; a tap moves on right away
  MIN_MIDDLE_STEPS: 1, // actions between bringing it up and the finish
  MAX_MIDDLE_STEPS: 2,
  MIN_CLOCK: 15, // game-clock seconds it uses up
  MAX_CLOCK: 30,
  RESULT_TIME: 1.6, // real seconds the outcome shows (a tap skips this too)
  TAP_GUARD: 0.35, // after you get the ball back, ignore pass and shot presses this long, so leftover taps do nothing
  GOAL_CHANCE: 0.35, // before the difficulty boost
  // How the other outcomes split up, as relative weights.
  SAVE_WEIGHT: 4,
  MISS_WEIGHT: 3,
  TURNOVER_WEIGHT: 3,
};

/* ───────────────────────────── Teams ───────────────────────────── */
/** Placeholder names until team creation exists. About 6 letters fit on the scoreboard. */
export const TEAM_NAMES = { HOME: 'TEAM A', AWAY: 'TEAM B' };

/* ───────────────────────────── Field ───────────────────────────── */
export const FIELD = {
  WIDTH: 60,
  LENGTH: 110,
  GOAL_LINE_FROM_END: 15, // goal line distance from the end line
  GOAL_WIDTH: 2, // 6 ft
  GOAL_HEIGHT: 2, // 6 ft
  GOAL_DEPTH: 2.3, // how far the net extends behind the goal line
  CREASE_RADIUS: 3, // attackers can't step inside
  RESTRAINING_FROM_GOAL_LINE: 20,
  SHOOTING_RANGE: 15, // max distance from goal center to start a shot
};

/* ───────────────────────────── Difficulty (PRD §3.8) ───────────────────────────── */
export const DIFFICULTY_LEVELS = {
  ROOKIE: { defenderReaction: 0.4, goalieReaction: 0.35, cpuSimBoost: -0.15 },
  VARSITY: { defenderReaction: 0.25, goalieReaction: 0.25, cpuSimBoost: 0 },
  ALL_AMERICAN: { defenderReaction: 0.15, goalieReaction: 0.18, cpuSimBoost: 0.1 },
  LEGEND: { defenderReaction: 0.1, goalieReaction: 0.12, cpuSimBoost: 0.2 },
};
/** Milestone 1 always plays on Varsity. */
export const DIFFICULTY = DIFFICULTY_LEVELS.VARSITY;

/* ───────────────────────────── Movement ───────────────────────────── */
export const MOVEMENT = {
  SPEED_AT_1: 5.5, // top speed of a Speed-1 player
  SPEED_AT_10: 8.5, // top speed of a Speed-10 player
  CRADLE_PENALTY: 0.1, // ball carrier runs 10% slower (PRD §2.2)
  ACCEL_TIME: 0.15, // seconds to reach full speed or stop (PRD §2.2). Higher = heavier feel
  PLAYER_RADIUS: 0.9, // body size for collisions and drawing
  GOALIE_RADIUS: 1.0,
  GOALIE_MASS: 3, // collision weight (attackers are 1)
  AI_ARRIVE_DIST: 0.3, // AI stops when this close to its target
  AI_SLOW_RADIUS: 1.5, // AI starts easing off inside this distance
  FACING_MIN_SPEED: 0.6, // below this speed a player keeps facing the same way
};

/* ───────────────────────────── Passing (PRD §2.3) ───────────────────────────── */
export const PASS = {
  PICK_RADIUS_IN_GOAL_PX: 7, // tighter radius for a teammate standing under the goal view
  PICK_RADIUS_PX: 16, // how close to a teammate a touch/click must start to begin a pass
  MAX_AIM_REAL_TIME: 2.0, // bullet-time aim window (real seconds), then the pass auto-releases
  LEAD_YD_PER_PX: 0.2, // slingshot: 1 px of pull moves the aim point this far (opposite way)
  MAX_LEAD_YD: 8, // max distance the aim point can be from the receiver
  MAX_PULL_PX: 45, // pull length that counts as a full-power pass
  LOB_SPEED: 9, // ground speed of the softest pass (high arc)
  FLAT_SPEED: 22, // ground speed of the hardest pass (flat line)
  ACCURACY_SPEED_BONUS: 0.08, // Accuracy-10 passers throw this much faster
  RELEASE_Z: 1.6, // height the ball leaves the stick
  CATCH_Z: 1.5, // height the arc is solved to arrive at
  MIN_FLIGHT_TIME: 0.15,
  ERROR_BASE_YD: 0.8, // aim-point error radius before modifiers
  ERROR_AT_1: 1.5, // error multiplier for Accuracy 1
  ERROR_AT_10: 0.35, // error multiplier for Accuracy 10
  STICK_REACH_Z: 2.6, // a ball below this height can be caught or knocked down
  INTERCEPT_RADIUS: 1.1, // a defender's stick reach for passes
  INTERCEPT_AT_1: 0.12, // chance a Defense-1 defender gets a stick on a reachable pass
  INTERCEPT_AT_10: 0.45,
  PICK_OFF_SHARE: 0.4, // of successful interceptions, the share that are clean picks (else knock-downs)
  RELEASE_GRACE: 0.12, // seconds after release before interceptions can happen
  KNOCKDOWN_SPEED_KEEP: 0.3,
  CATCH_RADIUS: 1.6, // ball must pass this close to the receiver for a catch roll
  CATCH_BASE: 0.95, // catch chance when the ball arrives right on the stick
  CATCH_STICK_BONUS: 0.1, // added at Stick Skill 10 (scaled down for lower ratings)
  CATCH_DIST_PENALTY: 0.22, // minus this per yard the ball misses the receiver by
  CATCH_COMFORT_SPEED: 16, // passes faster than this get harder to catch
  CATCH_SPEED_PENALTY: 0.03, // minus this per yd/s over the comfort speed
  CATCH_MIN: 0.05,
  CATCH_MAX: 0.99,
  DROP_SPEED_KEEP: 0.25, // how much speed a dropped ball keeps
};

/* ───────────────────────────── Shooting (PRD §2.4) ───────────────────────────── */
export const SHOT = {
  TAP_POWER: 0.4, // power of a quick tap; holding charges up from here
  CHARGE_TIME: 0.7, // real seconds to fill the power meter to 100%
  MAX_CHARGE: 1.5, // the meter keeps filling into an overcharge zone up to 150%
  MAX_AIM_REAL_TIME: 2.2, // auto-release after this long
  AIM_PX_PER_U: 30, // drag started away from the goal view: px sideways to move the reticle center to post
  AIM_PX_PER_H: 60, // same, px up/down to move the reticle a full goal height
  DRAG_MAX_U: 0.95, // touch and drag aim always stays inside the posts (spread can still miss)
  DRAG_MIN_H: 0.05,
  DRAG_MAX_H: 0.95,
  AIM_DEFAULT_H: 0.5, // reticle height before any drag
  AIM_MAX_U: 1.2, // you can aim a bit outside the posts
  AIM_MAX_H: 1.2,
  BASE_SPREAD: 0.3, // accuracy circle radius (yd on the goal face) before modifiers
  ACC_FACTOR_AT_1: 1.5, // spread multiplier for Accuracy 1
  ACC_FACTOR_AT_10: 0.55, // spread multiplier for Accuracy 10
  POWER_K: 0.4, // spread grows by this × power (0..1)
  OVER_K: 1.5, // extra growth across the overcharge zone
  MOVE_K: 0.5, // extra growth at full running speed
  PRESSURE_K: 0.35, // extra growth per nearby defender
  PRESSURE_RADIUS: 2.5, // defenders this close count as pressure
  BOUNCE_MAX_H: 0.22, // aim below this → bounce shot
  SIDEARM_MAX_H: 0.55, // aim below this → sidearm, above → overhand
  MIN_SPEED: 11, // shot speed at 0% power
  MAX_SPEED: 32, // shot speed at 100% power
  SHOT_POWER_AT_1: 0.8, // speed multiplier for Shot Power 1
  SHOT_POWER_AT_10: 1.2,
  TYPE_SPEED: { OVERHAND: 1, SIDEARM: 0.93, BOUNCE: 0.88 },
  RELEASE_Z: 1.7,
  OVERHAND_ARC_YD: 0.3, // overhand shots rise this much mid-flight
  SIDEARM_CURVE_YD: 0.6, // sidearm shots bow sideways this much
  BOUNCE_DIST: 2.5, // bounce shots hit the turf this far in front of the goal line
  POST_BAND: 0.12, // shots within this many yd outside the frame ring the post
  POST_REBOUND_SPEED: 8,
  POST_REBOUND_VZ: 2.5,
  POST_REBOUND_SPREAD: 0.7, // radians of random rebound angle
  WIDE_CARRY_SPEED_KEEP: 0.6,
};

/* ───────────────────────────── Goalie (PRD §2.4.6, §3.7) ───────────────────────────── */
export const GOALIE = {
  ARC_RADIUS: 1.4, // how far out of the goal the goalie plays
  MAX_ARC_ANGLE_DEG: 70, // how far round the arc the goalie follows the ball
  MOVE_SPEED: 5, // goalie's speed on the field
  REACTION_MULT_AT_1: 1.3, // × difficulty reaction time for Goaltending 1
  REACTION_MULT_AT_10: 0.7,
  READY_H: 0.45, // stick/body height on the goal face before reacting
  REACT_SPEED_AT_1: 3.0, // yd/s the goalie can move across the goal face after reacting
  REACT_SPEED_AT_10: 4.6,
  SAVE_AT_BODY: 0.9, // save chance when the ball arrives right where the goalie is
  REACH_YD: 0.7, // save chance falls to 0 at this distance on the goal face
  RATING_SAVE_AT_1: 0.85,
  RATING_SAVE_AT_10: 1.15,
  BOUNCE_MULT: 0.75, // bounce shots are harder to read
  CORNER_U: 0.7, // |u| at or past this…
  CORNER_H_HIGH: 0.8, // …and h at or above this…
  CORNER_H_LOW: 0.2, // …or h at or below this counts as a corner
  CORNER_MULT: 0.7,
  STICK_SIDE: 1, // +1 = stick on the goalie's right as seen by the shooter (u > 0); -1 flips it
  STICK_SIDE_BONUS: 0.08, // PRD: stick-side shots are easier to save. Set negative to reverse
  MAX_SAVE: 0.95,
  BEATEN_GAP_YD: 0.5, // display only: after a goal the stick is drawn at least this far from the ball
};

/* ───────────────────────────── Defenders (PRD §3.6) ───────────────────────────── */
export const DEFENDER = {
  REACTION_MULT_AT_1: 1.3, // × difficulty reaction time for Defense 1
  REACTION_MULT_AT_10: 0.7,
  PRESS_DIST: 2.0, // distance goal-side of the ball carrier
  MARK_DIST: 2.4, // distance goal-side of an off-ball attacker
  BALL_SAG: 0.15, // off-ball defenders lean this fraction toward the ball
  SPEED_MULT: 0.95, // defenders run backwards-ish, a touch slower
  BODY_MASS: 2.5, // attackers are 1. Higher = harder to bulldoze (dodges beat defenders in M2)
  CATCHUP_GAIN: 3, // how hard a defender closes the gap to their spot (per second). Higher = stickier
};

/* ───────────────────────────── Teammate AI (PRD §3.5) ───────────────────────────── */
export const TEAMMATE = {
  SPOTS: [
    { x: 30, y: 9 }, // X, behind the goal
    { x: 19, y: 20 }, // left wing
    { x: 41, y: 20 }, // right wing
    { x: 22, y: 30 }, // left top
    { x: 38, y: 30 }, // right top
    { x: 30, y: 34 }, // top center
  ],
  SPACING: 5, // keep at least this far from the ball carrier
  REPOSITION_MIN: 3, // seconds between picking new spots
  REPOSITION_MAX: 5,
  CUT_INTERVAL_MIN: 2, // seconds between cuts to the goal
  CUT_INTERVAL_MAX: 4,
  CUT_DURATION: 1.4,
  CUT_Y_FROM_GOAL_LINE: 5, // cuts aim this far in front of the goal line
  CUT_X_SPREAD: 4, // ± sideways randomness of the cut target
  OPEN_DIST: 3.5, // no defender this close → teammate calls for the ball
  CALL_DURATION: 0.8, // how long the "!" shows
  CALL_COOLDOWN: 3,
};

/* ───────────────────────────── Ball ───────────────────────────── */
export const BALL = {
  GRAVITY: 10.7, // yd/s² (9.8 m/s²)
  BOUNCE_RESTITUTION: 0.4,
  BOUNCE_GROUND_KEEP: 0.8, // ground speed kept on each bounce
  MIN_BOUNCE_VZ: 1, // below this the ball stops bouncing
  GROUND_FRICTION: 7, // yd/s² of slowdown when rolling
  ROLL_STOP_SPEED: 0.2,
  SCOOP_RADIUS: 1.0, // a loose ball this close to a player is scooped (auto in M1)
  SCOOP_MAX_Z: 0.6,
  CARRY_OFFSET: 0.9, // stick head distance in front of the carrier
  CARRY_Z: 1.6, // stick head height
  OUT_OF_BOUNDS_INSET: 1, // restart spot is this far inside the line
  TRAIL_LENGTH: 8, // shot/pass trail dots
};

/* ───────────────────────────── Camera ───────────────────────────── */
export const CAMERA = {
  FOLLOW_RATE: 6, // higher = snappier follow
  LOOK_AHEAD_YD: 8, // camera sits this far ahead of the ball toward the goal
  CENTER_Y_PX: 102, // screen row the camera centers on: the middle of the space below the scoreboard
  // World limits. World x runs down the screen (sideline to sideline), world y runs right to left.
  MIN_X: 17.5,
  MAX_X: 41.5,
  MIN_Y: 36, // the attacked end line sits near the right edge
  MAX_Y: 74,
};

/* ───────────────────────────── Input ───────────────────────────── */
export const INPUT = {
  SHOOT_ZONE_START: 0.5, // touches right of this fraction of the screen are shots (left = joystick)
  JOYSTICK_RADIUS_PX: 18, // pull this far for full speed
  JOYSTICK_DEAD_ZONE: 0.15, // fraction of radius ignored
  PAUSE_BUTTON: { x: 298, y: 0, w: 22, h: 24 }, // right end of the scoreboard
};

/* ───────────────────────────── HUD ───────────────────────────── */
export const HUD = {
  INSET_CX: 160, // center x of the goal view used for shooting
  INSET_BOTTOM: 138, // turf line of the close-up
  INSET_PX_PER_YD: 50, // close-up zoom
  INSET_MARGIN: 10,
  INSET_TOUCH_SLOP: 14, // touches this far outside the goal view still count as on it
  HINT_DURATION: 10, // seconds the control hints show
  POP_TIME: 1.2, // seconds a text pop lasts
};

/* ───────────────────────────── Prototype lineup ───────────────────────────── */
const ATT_RATINGS = { speed: 7, stickSkill: 7, shotPower: 7, accuracy: 7, defense: 3, goaltending: 1, faceoff: 3, stamina: 7 };

export const PROTOTYPE: { SEED: number; START_JITTER: number; PLAYERS: PrototypePlayer[] } = {
  SEED: 20261126,
  START_JITTER: 1.5, // random yd added to start spots each play
  PLAYERS: [
    { id: 'A1', name: 'ACE', team: 'HOME', role: 'ATT', x: 30, y: 44, hasBall: true, ratings: { ...ATT_RATINGS } },
    { id: 'A2', name: 'BLAZE', team: 'HOME', role: 'ATT', x: 44, y: 28, ratings: { ...ATT_RATINGS, speed: 8, shotPower: 6 } },
    { id: 'A3', name: 'DASH', team: 'HOME', role: 'ATT', x: 16, y: 28, ratings: { ...ATT_RATINGS, accuracy: 8, speed: 6 } },
    {
      id: 'D1', name: 'WALL', team: 'AWAY', role: 'DEF', x: 30, y: 41, marks: 'A1',
      ratings: { speed: 6, stickSkill: 5, shotPower: 3, accuracy: 4, defense: 6, goaltending: 1, faceoff: 2, stamina: 7 },
    },
    {
      id: 'D2', name: 'BRICK', team: 'AWAY', role: 'DEF', x: 42, y: 25, marks: 'A2',
      ratings: { speed: 6, stickSkill: 5, shotPower: 3, accuracy: 4, defense: 6, goaltending: 1, faceoff: 2, stamina: 7 },
    },
    {
      id: 'D3', name: 'STONE', team: 'AWAY', role: 'DEF', x: 18, y: 25, marks: 'A3',
      ratings: { speed: 6, stickSkill: 5, shotPower: 3, accuracy: 4, defense: 6, goaltending: 1, faceoff: 2, stamina: 7 },
    },
    {
      id: 'G1', name: 'VAULT', team: 'AWAY', role: 'GOALIE', x: 30, y: 16.4,
      ratings: { speed: 5, stickSkill: 6, shotPower: 3, accuracy: 5, defense: 4, goaltending: 7, faceoff: 1, stamina: 7 },
    },
  ],
};
