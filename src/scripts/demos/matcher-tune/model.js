// The matching rule from firmware/shared/matcher_core.h, plus a made-up plasma
// for it to tune. No DOM here, so the rule can be replayed against the real log
// (tests/impedance-page.test.mjs does that).

export const ENTER = 1.2; // VSWR_MATCH_ENTER: matched below this
export const EXIT = 1.4; // VSWR_MATCH_EXIT: tune again above this
export const GRAD_SCALE = 0.025;
export const MIN_STEP = Math.PI / 700;
export const MAX_STEP = Math.PI / 36;
export const MAX_ROT = Math.PI;
const STEPS_PER_RAD = 63.66197;
export const MICROSTEPS = 64;
const FIRST_SLOPE = 0.1; // lossGrad1 and lossGrad2 at power-up

const DEG = Math.PI / 180;
export const toRad = degrees => degrees * DEG;
export const toDeg = radians => radians / DEG;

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

// The plasma. Contours of equal VSWR are tilted ellipses around one best pair of
// angles. SLOPE_1, SLOPE_2 and TILT are round numbers near a fit to the second
// logged recovery (2.8, 1.1 and -0.73 per radian of counted travel). The shape is
// a simplification: a real plasma's surface is not this regular.
const SLOPE_1 = 2.6;
const SLOPE_2 = 1.3;
const TILT = -0.5;

/** Distance from the best match. VSWR is exp(distance), so 0 is a perfect 1.0. */
export function distance(angles, best) {
  const a = (angles[0] - best[0]) * SLOPE_1;
  const b = (angles[1] - best[1]) * SLOPE_2;
  return Math.sqrt(a * a + 2 * TILT * a * b + b * b);
}
export const plasmaVswr = (angles, best) => Math.exp(distance(angles, best));

/** Ellipse of constant VSWR: half-axes in radians and rotation in degrees. */
export function contour(vswr) {
  const p = SLOPE_1 ** 2, q = TILT * SLOPE_1 * SLOPE_2, r = SLOPE_2 ** 2;
  const mid = (p + r) / 2, half = Math.hypot((p - r) / 2, q);
  const d = Math.log(vswr);
  // The gentle direction gives the long axis.
  const angle = Math.atan2(mid - half - p, q);
  return { long: d / Math.sqrt(mid - half), short: d / Math.sqrt(mid + half), turn: toDeg(angle) };
}

// The part of the 0 to 180 degree travel that the demo shows, so the match is big
// enough to see. The controller itself still has the full travel and its limits.
export const VIEW = [30, 150];

export const START = [toRad(90), toRad(90)]; // where homing leaves both shafts
const BEST_SPOTS = [[80, 125], [105, 120], [85, 85], [65, 75], [60, 105]].map(spot => spot.map(toRad));

export function createTuner() {
  const tuner = {
    angles: [...START],
    best: [...BEST_SPOTS[0]],
    slopes: [FIRST_SLOPE, FIRST_SLOPE],
    matched: false,
    axis: 0,
    spot: 0,
    vswr: 0,
    measure() {
      tuner.vswr = plasmaVswr(tuner.angles, tuner.best);
      tuner.matched = latch(tuner.matched, tuner.vswr);
      return tuner.vswr;
    },
    turnTo(axis, radians) {
      tuner.angles[axis] = Math.min(MAX_ROT, Math.max(0, radians));
      return tuner.measure();
    },
    /** The controller always starts a pair of moves with motor 1. */
    handOver() { tuner.axis = 0; tuner.measure(); },
    /** One motor move, or null when the firmware would leave both motors alone. */
    move() {
      const { axis } = tuner;
      if (axis === 0 && tuner.matched) return null;
      const from = tuner.angles[axis], before = tuner.measure();
      const step = nextStep(tuner.slopes[axis], from);
      const to = Math.min(MAX_ROT, Math.max(0, from + step));
      const after = tuner.turnTo(axis, to);
      if (to !== from) tuner.slopes[axis] = slopeFrom(before, after, to - from);
      tuner.axis = 1 - axis;
      return { axis, from, to, before, after };
    },
    /** A different best match that the present angles do not already suit. */
    bigChange() {
      for (let tries = 0; tries < BEST_SPOTS.length; tries++) {
        tuner.spot = (tuner.spot + 1) % BEST_SPOTS.length;
        if (plasmaVswr(tuner.angles, BEST_SPOTS[tuner.spot]) > 1.8) break;
      }
      return [...BEST_SPOTS[tuner.spot]];
    },
  };
  tuner.measure();
  return tuner;
}

// 17 ms per reading is the spacing in the chamber log; the rest is in the code:
// 200 us per microstep, a 5 ms pause, and a reading before and after each move.
export function firmwareMillis(move) {
  const pulses = Math.round(Math.abs(move.to - move.from) * STEPS_PER_RAD * MICROSTEPS);
  return pulses * 0.2 + 5 + 34;
}
