// Shapes and timing for the homepage section openings. Everything here is a
// pure function of progress, so scrolling back plays each opening in reverse.
export const clamp = n => Math.max(0, Math.min(1, n));
export const lerp = (a, b, t) => a + (b - a) * t;
export const span = (p, from, to) => clamp((p - from) / (to - from));
export const easeOut = t => 1 - (1 - t) ** 3;
export const easeInOut = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
export const overshoot = t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const n = value => Math.round(value * 100) / 100;

function bezier([a, b, c, d], t) {
  const u = 1 - t;
  const at = i => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  const slope = i => 3 * u * u * (b[i] - a[i]) + 6 * u * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i]);
  return { x: at(0), y: at(1), dx: slope(0), dy: slope(1) };
}

/* Star ------------------------------------------------------------------- */

const INNER = .56;
const corners = Array.from({ length: 10 }, (_, i) => {
  const angle = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? INNER : 1;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});

// A soft five-pointed star, the same family as the one beside “Two Kirbys”.
export function starPath(cx, cy, radius, turn = 0) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const put = ([x, y]) => `${n(cx + (x * cos - y * sin) * radius)} ${n(cy + (x * sin + y * cos) * radius)}`;
  const toward = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return `${corners.map((corner, i) => {
    const soft = i % 2 ? .16 : .3;
    const before = corners[(i + 9) % 10], after = corners[(i + 1) % 10];
    return `${i ? 'L' : 'M'}${put(toward(corner, before, soft))}Q${put(corner)} ${put(toward(corner, after, soft))}`;
  }).join('')}Z`;
}

// The radius whose inner corners clear the farthest corner of the stage.
export function starCover(cx, cy, width, height) {
  return Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) / INNER * 1.04;
}

export function starOpening(p, width, height) {
  const flight = [[1.06, 1.02], [.94, .3], [.6, .16], [.5, .56]];
  const seat = { x: width * .5, y: height * .56 };
  const small = Math.max(30, width * .026);
  const cover = starCover(seat.x, seat.y, width, height);
  const at = t => {
    const point = bezier(flight, t);
    return { x: point.x * width, y: point.y * height };
  };
  const travel = easeInOut(span(p, 0, .3));
  const place = at(travel);
  const turn = -Math.PI * 2.4 * (1 - travel) + .5 * easeInOut(span(p, .3, 1));
  // Growth is proportional, so the three edges keep an even band between them.
  const grow = (from, to) => {
    const t = span(p, from, to);
    return t ? small * (cover / small) ** (1 - (1 - t) ** 1.5) : 0;
  };
  const gold = Math.max(small * lerp(.7, 1, travel), grow(.28, .88));
  return {
    turn, place,
    gold: p > 0 ? gold : 0,
    pink: grow(.345, .94),
    stage: grow(.41, .99),
    sparks: [1, 2, 3, 4].map(i => {
      const t = travel - i * .085;
      const point = at(clamp(t));
      return { ...point, radius: t > 0 ? small * (.46 - i * .085) * (1 - span(p, .26, .36)) : 0 };
    }),
    rise: 1 - easeOut(span(p, .5, 1)),
    seat: span(p, .8, 1)
  };
}

/* Doors and portrait ------------------------------------------------------ */

// `frame` is the portrait's resting box and `title` its heading's, both in
// stage coordinates. The photo waits between the two cards at about their scale,
// then slides to its place and draws the name out from behind it. `copyEnd` is
// where the lines under the name end and `below` where the next block starts.
export function portraitOpening(p, width, frame, title, copyEnd, below) {
  // The first stretch is a rest, so the Kirbys can be read before they part.
  const open = easeInOut(span(p, .1, .5));
  const slide = easeInOut(span(p, .29, .64));
  const settle = easeInOut(span(p, .62, .88));
  const wide = Math.max(frame.size, Math.min(frame.size * 1.3, below - frame.y - 24));
  const size = lerp(wide, frame.size, slide);
  const left = lerp((width - wide) / 2, frame.x, slide);
  const edge = left + size;
  const big = Math.min(width * .092, 150) / title.size;
  const scale = lerp(big, 1, settle);
  // Fully behind the photo at first, whichever of the two is wider.
  const x = lerp((width + wide) / 2 - title.width * big, title.x, slide);
  const y = lerp(frame.y + (size - title.height * big) / 2, title.y, settle);
  return {
    door: open * width / 2,
    // Its top edge stays on the line it rests on.
    photo: { x: left - frame.x, y: 0, scale: size / frame.size },
    title: {
      x: x - title.x,
      y: y - title.y,
      scale,
      // How much of the name the photo still hides, in the name's own pixels.
      hidden: Math.max(0, (edge - x) / scale)
    },
    slide, settle,
    // The name uncovers the lines beneath it as it draws back to its own size.
    line: Math.max(y + title.height * scale, lerp(copyEnd, title.y + title.height, settle)),
    sticker: span(p, .86, .97)
  };
}

/* Climbing wall ------------------------------------------------------------ */

// The yellow page is one wall, so everything on it rises together, at about the
// speed of the scroll. Its four holds turn tight on their bolts as they pass.
export function wallOpening(p, height) {
  return {
    // The first stretch is a rest, so Experience can be read before it is covered.
    drop: (1 - span(p, .08, 1)) * height,
    // Degrees left to turn, one hold after another.
    turns: [0, 1, 2, 3].map(i => -80 * (1 - easeOut(span(p, .3 + i * .08, .7 + i * .08))))
  };
}
