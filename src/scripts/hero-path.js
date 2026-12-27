// Where the matcher goes when the page scrolls. Everything is in units of the picture (1440 across its middle), counted
// from the top of the page, so the lift looks the same in every window. The renders of its shadow follow `rest`.
export const REST = [1012.10, 379.72], SEAT = [1013.85, 451.4], END = 843, POP = .12;
const LEAVE = 120, RISE = .5, FALL_BY = 270, WIDTH = 837.65;

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const settle = p => 1 - (1 - p) ** 3; // the journey's own curve

// How high the matcher is lifted off the bench after s units of scroll.
export const up = s => (55 * (1 - Math.exp(-s / 55)) + 52 * ease(s / 64)) * (1 - ease((s / END - .16) / .40));
// Its place in the picture there.
export const rest = q => [REST[0] + (SEAT[0] - REST[0]) * settle(q), REST[1] + (SEAT[1] - REST[1]) * settle(q) - up(q * END) + q * END];

// A curve through four points, smooth in speed and acceleration. It starts at speed v0 and ends at rest.
export function spline(x, X, Y, v0) {
  const h = [0, 1, 2].map(i => X[i + 1] - X[i]), d = [0, 1, 2].map(i => (Y[i + 1] - Y[i]) / h[i]);
  const a = 2 * (1 / h[0] + 1 / h[1]), b = 1 / h[1], c = 2 * (1 / h[1] + 1 / h[2]), n = a * c - b * b;
  const e = 3 * (d[0] / h[0] + d[1] / h[1]) - v0 / h[0], f = 3 * (d[1] / h[1] + d[2] / h[2]);
  const m = [v0, (e * c - b * f) / n, (a * f - b * e) / n, 0], i = x < X[1] ? 0 : x < X[2] ? 1 : 2, t = (x - X[i]) / h[i], u = 1 - t;
  return Y[i] * (1 + 2 * t) * u * u + Y[i + 1] * t * t * (3 - 2 * t) + h[i] * (m[i] * t * u * u - m[i + 1] * t * t * u);
}

// The way past the headline is one arc: the lift carries on up and slows, tips over as the words reach the matcher, comes
// down past them and settles into its section. `pose` is where the journey would put its middle, `top` the first line of
// the picture the window shows, `size` its width, `total` the scroll to the section, `header` the header's height.
// Returns how far to move it from there, and the scroll at which the arc turns over.
export function crossing(s, { pose, size, top, total, header }) {
  if (s <= LEAVE) return { shift: -up(s), tip: Infinity };
  if (s >= total) return { shift: 0, tip: 0 };
  const from = REST[1] - top, to = from + (pose - from) / settle(s / total), k = size / WIDTH;
  const free = x => from + (to - from) * settle(x / total) - up(x), start = free(LEAVE);
  const words = 740 - top, roof = header + 14 + 246 * k, low = 205 * k;
  let tip = (words - 20 - start - low - RISE * LEAVE) / (1 - RISE), high = start - RISE * (tip - LEAVE);
  if (high < roof) { high = Math.min(start, roof); tip = words - 20 - high - low; }
  tip = Math.max(LEAVE + 90, tip);
  const bottom = Math.max(to, high + FALL_BY), landed = Math.max(tip + 200, words + 140 - bottom + 244 * k), end = Math.min(landed + 220, total - 4);
  if (s >= end) return { shift: to - pose, tip };
  return { shift: spline(s, [LEAVE, tip, Math.min(landed, end - 60), end], [start, high, bottom, to], free(LEAVE + 1) - start) - pose, tip };
}

// A plasma dip, ms by ms: the match is knocked off, the matcher notices, and tunes it back with one small overshoot.
// `detune` runs from 1 (far off) through 0 (matched) to a little below. The light dims by how far off it is.
export const DIP_MS = 1900;
const TUNE = [[0, 0], [150, 1], [480, 1], [850, .4], [1000, .4], [1290, -.24], [1430, -.24], [1700, 0]];
export function detune(ms) {
  const i = TUNE.findIndex(([t]) => t > ms); if (i < 1) return 0;
  const [[t0, a], [t1, b]] = [TUNE[i - 1], TUNE[i]];
  return a + (b - a) * ease((ms - t0) / (t1 - t0));
}
export const dipAt = ms => .62 * Math.abs(detune(ms));
