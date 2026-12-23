// The two-angle map as SVG markup, drawn in screen pixels so labels keep their
// size. Shared by the live demo and the build-time picture.
import { contour, toDeg, toRad, VIEW } from "./model.js";

const LEVELS = [5, 3, 2, 1.2];
const round = value => Math.round(value * 10) / 10;

const SPAN = VIEW[1] - VIEW[0];
const across = (radians, size) => (toDeg(radians) - VIEW[0]) / SPAN * size;

export const place = (angles, size) => [across(angles[0], size), size - across(angles[1], size)].map(round);

/** The pair of angles under a point on the map, kept to what the map shows. */
export const anglesAt = (x, y, size) => [x, size - y].map(along => toRad(VIEW[0] + Math.min(1, Math.max(0, along / size)) * SPAN));

/** Contours of the simulated plasma around its best pair of angles. */
export function contours(best, size) {
  const [cx, cy] = place(best, size), unit = size / (SPAN * Math.PI / 180);
  const rings = LEVELS.map(level => {
    const { long, short, turn } = contour(level);
    return `<ellipse class="tune-ring${level === 1.2 ? " tune-ring--stop" : ""}" cx="${cx}" cy="${cy}" rx="${round(long * unit)}" ry="${round(short * unit)}" transform="rotate(${round(-turn)} ${cx} ${cy})"/>`;
  }).join("");
  // Each ring is named at its lowest point, or its highest if that is off the map.
  const labels = [5, 3, 2].map(level => {
    const { long, short, turn } = contour(level), t = turn * Math.PI / 180;
    const reach = Math.hypot(long * Math.sin(t), short * Math.cos(t)) * unit;
    const a = Math.atan2(short * Math.cos(t), long * Math.sin(t));
    const side = (long * Math.cos(a) * Math.cos(t) - short * Math.sin(a) * Math.sin(t)) * unit;
    const down = cy + reach < size - 10;
    const y = down ? cy + reach : cy - reach;
    if (y < 10 || y > size - 10) return "";
    return `<text class="tune-ring-label" x="${round(cx + (down ? -side : side))}" y="${round(y + 4)}" text-anchor="middle">${level === 5 ? "VSWR " : ""}${level}</text>`;
  }).join("");
  return `${rings}<path class="tune-best" d="M${cx - 5} ${cy}h10M${cx} ${cy - 5}v10"/>${labels}${name(cx, cy, size, "Best match")}`;
}

/** A label beside a point: right, else left, else below, whichever stays on the map. */
const name = (x, y, size, words) => {
  const width = words.length * 7.4 + 14;
  if (x + width < size - 4) return `<text class="tune-name" x="${round(x + 14)}" y="${round(y + 4)}">${words}</text>`;
  if (x - width > 4) return `<text class="tune-name" x="${round(x - 14)}" y="${round(y + 4)}" text-anchor="end">${words}</text>`;
  return `<text class="tune-name" x="${round(Math.min(size - width / 2, Math.max(width / 2, x)))}" y="${round(y > size - 30 ? y - 14 : y + 23)}" text-anchor="middle">${words}</text>`;
};

/** Names the dot until it is close enough to the best match for the labels to collide. */
export function here(angles, best, size) {
  const [x, y] = place(angles, size), [cx, cy] = place(best, size);
  return Math.abs(y - cy) < 26 && Math.abs(x - cx) < 110 ? "" : name(x, y, size, size < 260 ? "You" : "You are here");
}

export const grid = size => [60, 90, 120].map(angle => { const at = round((angle - VIEW[0]) / SPAN * size); return `<path class="tune-grid" d="M${at} 0V${size}M0 ${at}H${size}"/>`; }).join("");

export const trail = (points, size) => points.length ? "M" + points.map(point => place(point, size).join(" ")).join("L") : "";
