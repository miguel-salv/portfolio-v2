// The matching rule from firmware/shared/matcher_core.h. tests/impedance-page.test.mjs
// replays it against the chamber log.

export const ENTER = 1.2; // VSWR_MATCH_ENTER: matched below this
export const EXIT = 1.4; // VSWR_MATCH_EXIT: tune again above this
export const GRAD_SCALE = 0.025;
export const MIN_STEP = Math.PI / 700;
export const MAX_STEP = Math.PI / 36;
export const MAX_ROT = Math.PI;
const STEPS_PER_RAD = 63.66197;
export const MICROSTEPS = 64;

/** VSWR from the forward and reverse sense voltages, with the firmware's guard. */
export function vswrFromSense(forward, reverse) {
  const denom = forward - reverse;
  return denom > 0 ? (forward + reverse) / denom : 99;
}

/** Share of the forward power that comes back, 0 to 1. */
export const reflectedShare = vswr => ((vswr - 1) / (vswr + 1)) ** 2;

export const cost = vswr => (vswr - 1) ** 2;

/** Cost removed per radian travelled. Positive means that direction helped. */
export const slopeFrom = (before, after, travel) => (cost(before) - cost(after)) / travel;

export function clampMagnitude(value, min, max) {
  const sign = value < 0 ? -1 : 1;
  return sign * Math.min(max, Math.max(min, Math.abs(value)));
}

/** The next move for one motor, in radians, from the slope its last move found. */
export function nextStep(slope, angle, microsteps = MICROSTEPS) {
  let step = clampMagnitude(slope * GRAD_SCALE, MIN_STEP, MAX_STEP);
  if (angle >= MAX_ROT - MIN_STEP) step = -MIN_STEP;
  if (angle <= MIN_STEP) step = MIN_STEP;
  const perRad = STEPS_PER_RAD * microsteps;
  return Math.sign(step) * Math.ceil(Math.abs(step) * perRad) / perRad;
}

/** Between the two thresholds the last answer stands. */
export const latch = (matched, vswr) => vswr > EXIT ? false : vswr < ENTER ? true : matched;
