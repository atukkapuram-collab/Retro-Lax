/** Geometry of the big goal view ("inset") in the center of the screen: touch it to shoot. */
import { FIELD, HUD, SHOT } from '../data/balance';
import { clamp, type Vec } from '../core/vec';
import type { FacePoint } from '../match/entities';
import { GOAL_HALF_WIDTH } from '../match/field';

export const INSET_FRAME_W = FIELD.GOAL_WIDTH * HUD.INSET_PX_PER_YD;
export const INSET_FRAME_H = FIELD.GOAL_HEIGHT * HUD.INSET_PX_PER_YD;
export const INSET_TOP = HUD.INSET_BOTTOM - INSET_FRAME_H;

export const INSET_PANEL = {
  x: HUD.INSET_CX - INSET_FRAME_W / 2 - HUD.INSET_MARGIN,
  y: INSET_TOP - HUD.INSET_MARGIN,
  w: INSET_FRAME_W + HUD.INSET_MARGIN * 2,
  h: INSET_FRAME_H + HUD.INSET_MARGIN * 2,
};

const SLOP = HUD.INSET_TOUCH_SLOP;
/** Touches in here aim right where the finger is. A bit bigger than the panel. */
export const INSET_TOUCH = {
  x: INSET_PANEL.x - SLOP,
  y: INSET_PANEL.y,
  w: INSET_PANEL.w + SLOP * 2,
  h: INSET_PANEL.h + SLOP,
};

export function faceToInset(f: FacePoint): Vec {
  return {
    x: HUD.INSET_CX + f.u * GOAL_HALF_WIDTH * HUD.INSET_PX_PER_YD,
    y: HUD.INSET_BOTTOM - f.h * FIELD.GOAL_HEIGHT * HUD.INSET_PX_PER_YD,
  };
}

/** Mouse position over the close-up → aim (touch, drag, and Space + mouse). */
export function insetToFace(p: Vec): FacePoint {
  return {
    u: clamp((p.x - HUD.INSET_CX) / (GOAL_HALF_WIDTH * HUD.INSET_PX_PER_YD), -SHOT.AIM_MAX_U, SHOT.AIM_MAX_U),
    h: clamp((HUD.INSET_BOTTOM - p.y) / (FIELD.GOAL_HEIGHT * HUD.INSET_PX_PER_YD), 0, SHOT.AIM_MAX_H),
  };
}
