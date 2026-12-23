// Timing for the opening between the Kirby cards and About. A pure function of
// progress, so scrolling back plays it in reverse.
export const clamp = n => Math.max(0, Math.min(1, n));

// How far each card has moved from the middle. The first stretch is a rest, so
// the Kirbys can be read before they part.
export function doorAt(p, width) {
  const t = clamp((p - .1) / .9);
  return t * t * (3 - 2 * t) * width / 2;
}
