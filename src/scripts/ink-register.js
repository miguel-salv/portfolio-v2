// Registration of the two ink plates. `x` slides them apart, `r` turns them
// against each other: one error per capacitor. Both follow one curve: a soft
// start, a quick middle and a landing with one very small overshoot. The turn
// starts a moment after the slide, so the two overlap into one movement.
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const RATE = 10, DAMPING = .75, SOFT = .18, LAG = 100;
const DECAY = RATE * DAMPING, RINGING = RATE * Math.sqrt(1 - DAMPING * DAMPING);
const NEAR = .004, LANDED = .5; // under a third of a pixel, once past the overshoot

// A spring let go all at once lurches off the mark. Letting go over SOFT seconds
// eases it away instead. `area` is the integral of the plain spring's path.
const area = t => t <= 0 ? 0 : (2 * DECAY - Math.exp(-DECAY * t) *
  (2 * DECAY * Math.cos(RINGING * t) + (DECAY * DECAY - RINGING * RINGING) / RINGING * Math.sin(RINGING * t))) / (RATE * RATE);
export function remaining(seconds) {
  const t = Math.max(0, seconds);
  return 1 - (Math.min(t, SOFT) - area(t) + area(t - SOFT)) / SOFT;
}

export function createRegister() {
  const at = { x: 0, r: 0 }, from = { x: 0, r: 0 }, clock = { x: 0, r: 0 };
  let haste = 1;
  // The clocks start below zero, which holds the plates where they are.
  const hold = (ms, lag = 0) => { from.x = at.x; from.r = at.r; clock.x = -ms; clock.r = -ms - lag; haste = 1; };

  return {
    at,
    get error() { return Math.min(1, Math.hypot(at.x, at.r)); },
    get matched() { return !at.x && !at.r; },
    // Place the plates and hold them there for `ms` before they settle.
    set(x, r, ms = 0) { at.x = x; at.r = r; hold(ms, LAG); },
    push(dx, dr, limit = 1, ms = 90) {
      at.x = clamp(at.x + dx, limit); at.r = clamp(at.r + dr, limit);
      hold(ms);
    },
    rush() { clock.x = Math.max(0, clock.x); clock.r = Math.max(0, clock.r); haste = 5; },
    step(elapsed) {
      for (const axis of ['x', 'r']) {
        if (!at[axis]) continue;
        clock[axis] += elapsed * haste;
        const seconds = clock[axis] / 1000, left = remaining(seconds);
        at[axis] = seconds > LANDED && Math.abs(left) < NEAR ? 0 : from[axis] * left;
      }
      return !at.x && !at.r;
    },
  };
}
