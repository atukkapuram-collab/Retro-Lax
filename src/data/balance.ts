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
  QUARTER_SECONDS: 135, // game-clock length of a quarter with quick-text defense. A game takes about 5 real minutes
  LIVE_QUARTER_SECONDS: 85, // same when you play defense, since more of the game is live. Also about 5 minutes
  RATE: 1.5, // game-clock seconds per second of live play (slow-mo slows the clock too)
  SHOT_CLOCK: 20, // seconds of live play to get a shot off
  CLEAR_SHOT_CLOCK: 30, // same, when you won the ball on defense and have the whole field to run
  THEIR_CLEAR_SHOT_CLOCK: 20, // Team B's, when they have the whole field to run
  DEFENSE_SHOT_CLOCK: 14, // Team B's, so a defensive stand stays short
  SHOT_CLOCK_WARN: 5, // turns red at this many seconds
  BREAK_TIME: 2, // real seconds between quarters
  BREAK_TAP_GUARD: 0.5, // a tap can skip the break after this long, so leftover taps don't
  FINAL_TAP_GUARD: 1, // same for the final screen
};

/* ───────────────────────────── Faceoffs (PRD §2.8), real seconds ───────────────────────────── */
export const FACEOFF = {
  READY_TIME: 0.9, // lining up; taps in here are ignored, so leftover taps never cost you a faceoff
  SET_MIN: 0.5, // wait between SET and GO. A tap in here is too early
  SET_MAX: 2,
  CPU_MIN: 0.21, // Team B's reaction time falls in this range with even ratings
  CPU_MAX: 0.41,
  PER_RATING: 0.01, // and shifts this much per point of Faceoff rating between the two
  RESULT_TIME: 0.3, // a beat before the ball squirts out
  // The winner knocks it back toward their own side, and the wings race in for it.
  BALL_SPEED_MIN: 7,
  BALL_SPEED_MAX: 11,
  BALL_ANGLE_MIN: 0.6, // radians off straight back, to one side or the other. Near 1.57 it's anyone's
  BALL_ANGLE_MAX: 1.35,
  CENTER_LOCK: 0.5, // seconds before the two who took it can scoop
  WING_X: 15, // wings line up this far either side of the middle
  WING_BACK: 3, // and this far on their own side
};

/* ───────────────────────────── Changing ends without stopping play ───────────────────────────── */
export const FLOW = {
  OPEN_FIELD_Y: 48, // farther out than this, everyone sprints
  OPEN_FIELD_SPEED: 1.35, // × top speed
  RESULT_TIME: 1, // real seconds a save, a wide shot or a whistle shows before play goes on
  PICKUP_MAX: 3, // real seconds more for the nearest player to get to a dead ball
  PICKUP_DIST: 1.2,
  BREAK_SPEED: 0.8, // × top speed: turning upfield as soon as their goalie has it
  // The goalie's throw after a save.
  OUTLET_TIME: 4, // if you never start a throw, your goalie picks somebody after this long
  OUTLET_RANGE: 46, // how far a full-power throw goes: farther than anyone else's
  THEIR_OUTLET_MIN: 0.7,
  THEIR_OUTLET_MAX: 1.3,
  OUTLET_AHEAD: 20, // teammates break this far upfield for it
  OUTLET_DEEP: 14, // and the middle one goes this much deeper
  OUTLET_CATCH: 0.93, // at least this likely to be caught if it gets there: they're looking for it
  OUTLET_LANES: [15, 30, 45],
};

/* ───────────────────────────── Simulated Team B attack (when playing defense is turned off) ───────────────────────────── */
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

/* ───────────────────────────── Your moves on defense ───────────────────────────── */
export const STOP = {
  // Tap: poke.
  POKE_HIT: 0.32, // × CHECK's chance to land one at any old time
  POKE_RECOVER: 0.75, // off balance this long after a miss
  POKE_COOLDOWN: 0.35,
  TELL_BONUS: 1.7, // × that again while they plant for a dodge or wind up a shot
  // Hold: body up. Slows and steers them, but a roll dodge beats it if you don't let go.
  BODY_SPEED: 0.75, // your speed while bodying
  BODY_RANGE: 2.7,
  BODY_SLOW: 0.45, // theirs
  BODY_PUSH: 2, // yd/s shoved away from you
  ROLL_STUN: 0.7, // you, after they roll off it
  // Swipe: lunge.
  LUNGE_TIME: 0.24,
  LUNGE_SPEED: 1.9, // × your top speed
  LUNGE_RECOVER: 0.6, // off balance after it, unless it paid off
  LUNGE_COOLDOWN: 0.4,
  LUNGE_REACH: 2.1, // stick reach for passes while lunging
  LUNGE_CUT_OFF: 2.6, // this close, a lunge stops a dodge
  LUNGE_PICK: 0.85, // chance to pick off a pass in that reach
  LUNGE_STRIP: 0.15, // chance to knock it loose when you cut off a dodge
  LUNGE_BLOCK: 0.9, // chance to block a shot you're in the way of
  // Swipe into the ball carrier: a body check.
  HIT_RANGE: 4.2, // they must be this close when you swipe
  HIT_COS: 0.8, // and this squarely where you swiped (1 = exactly)
  HIT_CONTACT: 2.3,
  HIT_LEGAL_COS: -0.4, // only from the front or side: below this, you're behind them and it does nothing
  HIT_LAND: 0.35, // chance it connects when they see it coming
  HIT_LAND_CUE: 0.75, // same, while they plant for a dodge or wind up a shot
  HIT_JAR: 0.6, // of hits that connect, how often the ball pops loose
  HIT_STUMBLE: 0.9, // seconds they're knocked off their feet
  HIT_MISS_RECOVER: 1.1, // you, after missing one: longer than any other miss
  HIT_LAND_RECOVER: 0.25,
  ASSIST_SPEED: 0.62, // with your thumb off the stick, your defender stays in front at this pace
  SWITCH_LEAD: 1.5, // on a loose ball, you switch to a teammate only if they're this much closer
  // Goalie. Real seconds, since the shot plays in slow motion.
  WATCH_TIME: 0.55, // you see the shooter from the goal this long before the ball leaves their stick
  SAVE_TIME: 1.3, // then how long the shot takes to arrive
  STICK_SPEED: 6, // yd/s the net can move across the goal: fast enough to feel stuck to your thumb
  STICK_START_H: 0.45, // it starts in the middle, this high
  RING_START: 1.2, // yd: the ring that closes in on where the ball will land, and how big it starts
  RING_END: 0.16,
  // The net's size, drawn exactly this big in the goalie view. A ball inside it is nearly always saved.
  NET_HALF_W: 0.21,
  NET_HALF_H: 0.31,
  SAVE_IN_NET: 0.95,
  SAVE_RIM: 1.3, // off the rim: the chance falls to 0 at this many times the net's size
};

/* ───────────────────────────── Team B's ball carrier ───────────────────────────── */
export const ATTACK = {
  START_BACK: 14, // yd farther out than your own attacks start, so you have time to get set
  DRIVE_SPEED: 0.8, // jogging it in, until they dodge
  ENGAGE_DIST: 3.8, // a defender this close in front makes them work for it
  PATIENCE_MIN: 0.3, // seconds of probing before a dodge
  PATIENCE_MAX: 0.8,
  TELL: 0.34, // they plant this long before a dodge: your cue
  ROLL_TELL: 0.42, // same, when you're bodying them
  TELL_SPEED: 0.25,
  BURST_TIME: 0.42,
  BURST_SPEED: 1.5, // × top speed
  PROBE_SPEED: 0.7,
  OPEN_SIDE_SHARE: 0.75, // how often a dodge goes to the side you left open
  SHOOT_FROM_MIN: 8, // each possession they pick a distance they like
  SHOOT_FROM_MAX: 12,
  WINDUP: 0.4, // before a shot
  WINDUP_SPEED: 0.4,
  DESPERATE_CLOCK: 3, // shoots from anywhere in range with this little left
  LAST_GASP_CLOCK: 1.2, // even with somebody in the way
  CORNER_SHARE: 0.7,
  OPEN_DIST: 2.2,
  MIN_PASS: 6,
  SEE_OPEN: 0.45, // how long they take to spot the player a slide left open
  PASS_WAIT_MIN: 2,
  PASS_WAIT_MAX: 5,
  BODIED_PASS_RUSH: 2, // looks to pass this much sooner while bodied
  CHASE_BOOST: 1.12, // after losing the ball, they sprint back this much faster until they're goal-side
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
  MAX_AIM_REAL_TIME: 2.0, // bullet-time aim window (real seconds), then the pass auto-releases
  MIN_PULL_PX: 5, // letting go with a shorter pull than this cancels the pass
  MAX_PULL_PX: 60, // pull length that counts as a full-power pass
  MAX_THROW_YD: 36, // how far a full-power pass goes (shorter pulls scale down evenly)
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
  JUMP_LAZY_SPEED: 12, // defenders leave their man to jump passes slower than this…
  JUMP_RANGE: 4, // …if they can get to the ball within this distance
  READ_BONUS: 0.25, // each earlier pass to the same player this possession: this much likelier to be picked off
  READ_MAX: 2, // …up to this many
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
  FULL_HOLD_TIME: 0.6, // the meter waits at 100% this long, so there's time to aim before it overcharges
  MAX_CHARGE: 1.5, // then it fills into an overcharge zone up to 150%: no faster, just wilder
  MAX_AIM_REAL_TIME: 2.6, // auto-release after this long
  AIM_PX_PER_U: 30, // drag started away from the goal view: px sideways to move the reticle center to post
  AIM_PX_PER_H: 60, // same, px up/down to move the reticle a full goal height
  DRAG_MAX_U: 0.95, // touch and drag aim always stays inside the posts (spread can still miss)
  DRAG_MIN_H: 0.05,
  DRAG_MAX_H: 0.95,
  AIM_DEFAULT_H: 0.5, // reticle height before any drag
  AIM_MAX_U: 1.2, // you can aim a bit outside the posts
  AIM_MAX_H: 1.2,
  BASE_SPREAD: 0.16, // accuracy circle radius (yd on the goal face) before modifiers
  ACC_FACTOR_AT_1: 1.5, // spread multiplier for Accuracy 1
  ACC_FACTOR_AT_10: 0.55, // spread multiplier for Accuracy 10
  POWER_K: 0.4, // spread grows by this × power (0..1)
  OVER_K: 1.5, // extra growth across the overcharge zone
  MOVE_K: 0.35, // extra growth at full running speed
  PRESSURE_K: 0.25, // extra growth per nearby defender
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
  REACT_SPEED_AT_1: 4.0, // yd/s the goalie can move across the goal face after reacting
  REACT_SPEED_AT_10: 6.0,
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
  CUSHION_FAR: 3.2, // space given to a moving ball carrier up the field
  CUSHION_NEAR: 2.3, // same, near the goal
  TIGHTEN_RANGE: 18, // "near" starts this far from the goal
  STEP_UP_DIST: 2.0, // they step up this close on a carrier who stands around
  SHADE_YD: 1.0, // how far they lean to the inside, leaving the outside open
  SHADE_FULL_AT: 5, // full lean once the carrier is this far off the middle
  BEATEN_BY: 0.4, // beaten once the carrier is this much closer to the goal
  SLIDE_DELAY: 0.5, // a beaten defender's help leaves this much later
  SLIDE_RANGE: 24, // help only comes when the carrier is this close to the goal
  LOOSE_LEAD: 0.25, // chasing a loose ball, they aim this many seconds ahead of it
  SLIDE_COOLDOWN: 2.5, // seconds between slides
  MARK_DIST: 2.4, // distance goal-side of an off-ball attacker
  BALL_SAG: 0.15, // off-ball defenders lean this fraction toward the ball
  SPEED_MULT: 0.95, // defenders run backwards-ish, a touch slower
  BODY_MASS: 1.6, // attackers are 1. Higher = harder to bulldoze
  CATCHUP_GAIN: 3, // how hard a defender closes the gap to their spot (per second). Higher = stickier
};

/* ───────────────────────────── Poke checks ───────────────────────────── */
export const CHECK = {
  RANGE: 2.9, // a defender this close (center to center) can start a poke
  REACH: 2.7, // the poke only lands if the carrier is still this close when it comes
  WINDUP: 0.45, // warning before the poke: the stick pulls back and flashes
  WINDUP_SPEED: 0.6, // fraction of top speed while winding up
  RECOVER: 0.55, // slowed this long after a poke
  RECOVER_SPEED: 0.35,
  COOLDOWN: 0.8, // seconds after recovering before they can poke again
  // Patience: fills at these rates (per second) while in range, pokes when full.
  RATE_STILL: 1.7,
  RATE_HEAD_ON: 1.7, // running straight at them
  RATE_MOVING: 0.6,
  RATE_SHOOTING: 1.4, // added while the carrier winds up a shot
  RATE_DECAY: 0.8, // drains this fast out of range
  PATIENCE_MIN: 0.7, // each poke picks a new limit in here, so it can't be counted out
  PATIENCE_MAX: 1.3,
  STILL_SPEED: 0.35, // below this fraction of top speed counts as standing around
  HEAD_ON_COS: 0.75, // how directly at them counts as head-on (1 = exactly)
  HIT_AT_1: 0.55, // chance a poke in reach lands, Defense 1
  HIT_AT_10: 0.95,
  STICK_SKILL_SAVE: 0.25, // taken off by Stick Skill 10
  HIT_STILL_MULT: 1.5,
  HIT_MOVING_MULT: 0.65,
  HIT_EXPOSED_MULT: 1.4, // right after a wasted dodge
  HIT_MIN: 0.1,
  HIT_MAX: 0.95,
  BOT_SIDE_SHARE: 0.45, // of pokes that land, the share that pop out on the defender's side
  POP_SPEED_MIN: 5, // how hard the ball is knocked away
  POP_SPEED_MAX: 8,
  POP_VZ: 2,
  POP_ANGLE: 0.7, // ± radians of randomness
  FUMBLE_TIME: 0.8, // the player who lost it needs this long before they can scoop it
  POKER_FUMBLE_TIME: 0.4, // and the one who knocked it loose this long
  // Shooting right at a defender who's between you and the goal can get blocked. Beat them first.
  BLOCK_RANGE: 3, // they must be this close
  BLOCK_COS: 0.65, // and this squarely in the way (1 = exactly)
  BLOCK_AT_1: 0.5, // chance to block, Defense 1
  BLOCK_AT_10: 0.8,
  BLOCK_SPEED: 7, // how hard a blocked shot bounces back
  BLOCK_ANGLE: 0.9, // ± radians of randomness
};

/* ───────────────────────────── Dodge ───────────────────────────── */
export const DODGE = {
  TIME: 0.28, // seconds of burst; pokes that come in this time miss
  SPEED_MULT: 1.35, // × the carrier's top speed
  COOLDOWN: 1.0,
  EXPOSED_TIME: 0.7, // after a dodge that beat no poke, you're off balance this long: a nearby defender pokes right away
  EXPOSED_SPEED: 0.7, // and you run at this fraction of your speed
  STUMBLE: 1.0, // how long a defender is out after you dodge their poke
  SLOWMO_TIME: 0.35, // real seconds
  SLOWMO_SCALE: 0.4,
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
  ACTION_ZONE_START: 0.5, // touches right of this fraction of the screen pass or shoot (left = joystick)
  JOYSTICK_RADIUS_PX: 18, // pull this far for full speed
  JOYSTICK_DEAD_ZONE: 0.15, // fraction of radius ignored
  SHOT_HOLD_TIME: 0.25, // in range, a press held still this long (real seconds) shoots instead of passing
  TAP_TIME: 0.25, // a press let go sooner than this, without sliding, dodges
  SWIPE_PX: 14, // on defense, a slide this long is a swipe
  // The little goal drawn around your thumb is exactly this drag area.
  SAVE_PX_PER_U: 30, // drag this far sideways to move the goalie's stick from the middle to a post
  SAVE_PX_PER_H: 50, // and this far to move it the full height of the goal
  BODY_HOLD_TIME: 0.18, // on defense, a press held still this long bodies up
  DEFENSE_TOGGLE: { x: 60, y: 122, w: 200, h: 26 }, // on the pause screen
  PAUSE_BUTTON: { x: 298, y: 0, w: 22, h: 24 }, // right end of the scoreboard
};

/* ───────────────────────────── Goalie's-eye view of Team B's shots ───────────────────────────── */
export const GOALIE_VIEW = {
  PX_PER_YD_X: 108, // size of the goal mouth on screen
  PX_PER_YD_Y: 70,
  GROUND_Y: 174, // the goal line's row
  EYE_Z: 1.35, // how high you're looking from
  EYE_BACK: 3, // higher = far things look bigger
  BALL_PX: 13, // the ball's radius when it reaches you
  BALL_MIN_PX: 5, // and never smaller than this, so you can always find it
  READABLE: 0.5, // 0 = true perspective, 1 = the ball flies in a straight line on screen
};

/* ───────────────────────────── HUD ───────────────────────────── */
export const HUD = {
  INSET_CX: 160, // center x of the goal view used for shooting
  INSET_BOTTOM: 138, // turf line of the close-up
  INSET_PX_PER_YD: 50, // close-up zoom
  INSET_MARGIN: 10,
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
