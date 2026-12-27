// The matcher's display is 128 pixels wide. Its face is part of the render, so a new expression is made from the render's
// own pixels: blank screen is copied over what has to go, and lit pixels from an eye become the new parts.
// MAPS place the display's pixels in each picture of the turn: x = a*u + c*v + e, y = b*u + d*v + f.
export const MAPS = [
  [2.1665, .1767, -.1019, 1.4879, 439.46, 368.84], [2.1377, .2038, -.1460, 1.4843, 433.83, 372.48],
  [2.1101, .2306, -.1885, 1.4730, 428.08, 376.07], [2.0810, .2588, -.2340, 1.4593, 422.52, 379.31],
  [2.0497, .2846, -.2721, 1.4472, 416.87, 382.32], [2.0163, .3107, -.3077, 1.4348, 411.37, 384.97],
  [1.9840, .3320, -.3372, 1.4209, 405.71, 387.74], [1.9492, .3527, -.3679, 1.4087, 400.30, 390.10],
  [1.9190, .3727, -.4026, 1.3907, 394.79, 392.56], [1.8822, .3984, -.4202, 1.3769, 389.39, 394.29],
  [1.8488, .4249, -.4460, 1.3674, 384.00, 395.41],
];
export const TALL = [2.4224, .2086, -.4280, 1.7687, 479.72, 2118.79];

const EYES = [[37, 22, 10, 14], [81, 22, 10, 14]];
const eyes = (dx = 0, dy = 0) => EYES.map(([u, v, w, h]) => [u + dx, v + dy, w, h]);
const smile = null; // already in the picture
const wide = [[47, 50, 6, 8], [75, 50, 6, 8], [50, 58, 28, 6]];
const small = [[58, 50, 12, 4], [58, 62, 12, 4], [54, 54, 4, 8], [70, 54, 4, 8]];
const sad = [[47, 60, 6, 6], [75, 60, 6, 6], [53, 54, 22, 6]];
export const MOODS = {
  smile: { eyes: null, mouth: smile },
  blink: { eyes: [[37, 28, 10, 3], [81, 28, 10, 3]], mouth: smile },
  wink: { eyes: [EYES[0], [79, 28, 14, 3]], mouth: wide },
  up: { eyes: eyes(2, -7), mouth: smile },
  oh: { eyes: [[37, 19, 10, 18], [81, 19, 10, 18]], mouth: small },
  proud: { eyes: [37, 81].flatMap(u => [[u - 2, 27, 5, 7], [u + 2, 22, 6, 6], [u + 7, 27, 5, 7]]), mouth: smile },
  sad: { eyes: eyes(0, 2), mouth: sad },
};
// The eyes can also glance a few pixels aside.
export const glance = (dx, dy) => dx || dy ? { eyes: eyes(dx * 5, dy * 4), mouth: smile } : MOODS.smile;

// Tuning, ms into it and `off` by -1 to 1: it looks at the chamber, then concentrates, and its smile ripples like the wave
// it is matching until that lies still. Drawn in steps, like everything else on this display.
const SMILE = [[47, 7, 52], [53, 7, 58], [59, 6, 58], [64, 6, 58], [69, 7, 58], [75, 6, 52]];
export const tuning = (ms, off) => {
  const beat = Math.floor(ms / 90), size = Math.min(1, Math.abs(off) * 1.25);
  return {
    eyes: ms < 430 ? eyes(-6, -5) : [[34, 24, 10, 8], [78, 24, 10, 8]],
    mouth: SMILE.map(([u, w, v], i) => [u, Math.round(v + (55 + 6 * Math.sin((i - beat) * Math.PI / 2) - v) * size), w, 6]),
  };
};

let spare = null;
export function drawFace(ctx, map, mood) {
  if (!map || !mood || (!mood.eyes && !mood.mouth)) return;
  const [a, b, c, d, e, f] = map, X = (u, v) => a * u + c * v + e, Y = (u, v) => b * u + d * v + f;
  const x0 = Math.floor(Math.min(X(0, 0), X(0, 80))), y0 = Math.floor(Y(0, 0)), w = Math.ceil(Math.max(X(128, 0), X(128, 80))) - x0, h = Math.ceil(Y(128, 80)) - y0;
  spare ??= document.createElement('canvas');
  spare.width = w; spare.height = h;
  const copy = spare.getContext('2d');
  copy.drawImage(ctx.canvas, x0, y0, w, h, 0, 0, w, h);
  const cell = (u, v, uw, vh) => { ctx.beginPath(); ctx.moveTo(X(u, v), Y(u, v)); ctx.lineTo(X(u + uw, v), Y(u + uw, v)); ctx.lineTo(X(u + uw, v + vh), Y(u + uw, v + vh)); ctx.lineTo(X(u, v + vh), Y(u, v + vh)); ctx.closePath(); };
  // du: how far to the left the clean screen is
  const blank = (u, v, uw, vh, du) => { ctx.save(); cell(u, v, uw, vh); ctx.clip(); ctx.drawImage(spare, x0 + a * du, y0 + b * du); ctx.restore(); };
  if (mood.eyes) { blank(33, 15, 18, 26, -18); blank(77, 15, 18, 26, 18); }
  if (mood.mouth) blank(43, 48, 42, 20, 42);
  // the middle of the left eye, stretched over each lit part
  const s = 3, lx = X(42, 29) - x0 - s / 2, ly = Y(42, 29) - y0 - s / 2;
  for (const [u, v, uw, vh] of [...mood.eyes || [], ...mood.mouth || []]) {
    const px = [X(u, v), X(u + uw, v), X(u, v + vh), X(u + uw, v + vh)], py = [Y(u, v), Y(u + uw, v), Y(u, v + vh), Y(u + uw, v + vh)], l = Math.min(...px) - 1, t = Math.min(...py) - 1;
    ctx.save(); cell(u, v, uw, vh); ctx.clip(); ctx.drawImage(spare, lx, ly, s, s, l, t, Math.max(...px) + 1 - l, Math.max(...py) + 1 - t); ctx.restore();
  }
}
