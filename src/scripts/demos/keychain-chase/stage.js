/* The board as an SVG string, so the page can render the same picture at build
   time that the demo drives later. No DOM here. */
import { BACK, BOARD } from "./board.js";
import { levels } from "./model.js";

const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from);

/** Which parts of the board are lit for a given state. */
export function flags(s, event) {
  const l = levels(s);
  return {
    clock: s.clock, power: l.power, u1: l.power, q1: l.power, done: l.done, press: s.pressed,
    // The carry line is drawn when its rising edge has just clocked U3, not for its resting level.
    carry: event === "loop" || event === "done",
    ...Object.fromEntries(range(5, 1).map(i => [`led-${i}`, l.led === i])),
  };
}

const LABEL_AT = { D1: [74.6, 66], D2: [58.6, 17.9], D3: [48.4, 28.2], D4: [12.6, 54.4], D5: [43, 76], U1: [61.4, 64.6], U2: [36.9, 60.6], U3: [49.2, 60.6], Q1: [66.6, 49.9], SW1: [55.9, 28.9] };

const WIRES = ["clock", "carry", "done", "power", "led-1", "led-2", "led-3", "led-4", "led-5"];

const chip = ([x, y], h, state = "") => `<g class="kc-chip${state}">${range(h > 6 ? 8 : 4).map(i => `<path d="M${x - 3} ${(y - (h > 6 ? 4.445 : 1.905) + i * 1.27).toFixed(2)}h6"/>`).join("")}<rect x="${x - 1.95}" y="${y - h / 2}" width="3.9" height="${h}"/></g>`;

export function boardSvg(on = {}) {
  const lit = key => on[key] ? " is-on" : "";
  const { parts, windows, small } = BACK;
  const [bx, by] = parts.U4;
  const [sx, sy] = parts.SW1;
  return `<svg class="kc-board-svg" viewBox="-1 -1 ${BOARD.width + 2} ${BOARD.height + 2}" role="img" aria-label="Drawing of the back of the keychain, placed from the board file: button SW1, coin cell, timer U1, counters U2 and U3, transistor Q1, and LEDs D1 to D5 around the edge.">
<defs><radialGradient id="kc-glow"><stop offset="0" stop-color="#ffd84a" stop-opacity=".95"/><stop offset=".3" stop-color="#ffc62e" stop-opacity=".55"/><stop offset="1" stop-color="#ffc62e" stop-opacity="0"/></radialGradient></defs>
<path class="kc-mask" fill-rule="evenodd" d="${BACK.outline}M${BACK.hole[0] - 2.25} ${BACK.hole[1]}a2.25 2.25 0 1 0 4.5 0a2.25 2.25 0 1 0 -4.5 0Z"/>
<path class="kc-copper" d="${BACK.traces}"/>
${WIRES.map(k => `<path class="kc-net kc-net--${k}${lit(k)}" data-k="${k}" d="${BACK.nets[k]}"/>`).join("")}
${small.map(([x, y, up]) => { const [w, h] = up ? [1.25, 2] : [2, 1.25]; return `<rect class="kc-small" x="${(x - w / 2).toFixed(2)}" y="${(y - h / 2).toFixed(2)}" width="${w}" height="${h}"/>`; }).join("")}
<circle class="kc-cell" cx="${bx}" cy="${by}" r="10"/><text class="kc-cell-text" x="${bx}" y="${by + 1.2}">3 V</text>
${chip(parts.U1, 4.9, `${lit("u1")}" data-k="u1`)}${chip(parts.U2, 9.9)}${chip(parts.U3, 9.9)}
<rect class="kc-q1${lit("q1")}" data-k="q1" x="${parts.Q1[0] - 1.45}" y="${parts.Q1[1] - .8}" width="2.9" height="1.6"/>
${range(5, 1).map(i => { const [x, y] = windows[`D${i}`]; const [lx, ly] = parts[`D${i}`]; const [w, h] = i === 3 ? [1.1, 3.2] : [3.2, 1.1]; return `<rect class="kc-lamp-body" x="${lx - w / 2}" y="${ly - h / 2}" width="${w}" height="${h}"/><circle class="kc-window" cx="${x}" cy="${y}" r="2"/><g class="kc-light${lit(`led-${i}`)}" data-k="led-${i}"><circle cx="${x}" cy="${y}" r="7.5" fill="url(#kc-glow)"/><circle class="kc-light-core" cx="${x}" cy="${y}" r="2"/></g>`; }).join("")}
<g class="kc-sw${lit("press")}" data-k="press" data-sw><rect x="${sx - 6}" y="${sy - 6}" width="12" height="12"/><rect class="kc-sw-plate" x="${sx - 4.9}" y="${sy - 4.9}" width="9.8" height="9.8"/><circle class="kc-sw-cap" cx="${sx}" cy="${sy}" r="3.5"/><circle class="kc-sw-hit" cx="${sx}" cy="${sy}" r="9.5"/></g>
<g class="kc-refs">${Object.entries(LABEL_AT).map(([name, [x, y]]) => `<text x="${x}" y="${y}">${name}</text>`).join("")}</g>
</svg>`;
}

export const stageMarkup = (s, event) => `<div class="kc-board">${boardSvg(flags(s, event))}</div>`;

export const controlsMarkup = note => `<p class="demo-status kc-note" data-note>${note}</p>
<div class="kc-run">
<button type="button" class="demo-button demo-button--primary" data-press>Press the button</button>
<button type="button" class="demo-button" data-step>Next pulse</button>
</div>
<p class="sr-only" role="status" data-live></p>`;
