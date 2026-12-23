/* The board and the logic diagram as SVG strings, so the page can render the
   same picture at build time that the demo drives later. No DOM here. */
import { BACK, BOARD } from "./board.js";
import { LOOPS, PULSES, levels } from "./model.js";

const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from);

/** Which parts of the picture are lit for a given state. */
export function flags(s, event) {
  const l = levels(s);
  const on = {
    clock: s.clock, power: l.power, u1: l.power, q1: l.power, done: l.done,
    // The carry line is drawn when its rising edge has just clocked U3, not for its resting level.
    carry: event === "loop" || event === "done",
    reset: l.u3Reset, press: s.pressed,
  };
  for (const i of range(6)) on[`u2-${i}`] = s.u2 === i;
  for (const i of range(5, 1)) on[`led-${i}`] = l.led === i;
  for (const i of range(10)) on[`u3-${i}`] = s.u3 === i;
  return on;
}

export function labels(s) {
  const l = levels(s);
  return {
    u1: l.power ? "ticking" : "no power",
    q1: l.power ? "on" : "off",
    pulse: `${s.pulses} of ${PULSES}`,
    loop: `${Math.min(LOOPS, Math.floor(s.pulses / 6) + (s.pulses < PULSES && s.pulses > 0 ? 1 : 0))} of ${LOOPS}`,
    time: `${(s.elapsed / 1000).toFixed(1)} s`,
  };
}

const LABEL_AT = { D1: [74.6, 66], D2: [58.6, 17.9], D3: [48.4, 28.2], D4: [12.6, 54.4], D5: [43, 76], U1: [61.4, 64.6], U2: [36.9, 60.6], U3: [49.2, 60.6], Q1: [66.6, 49.9], SW1: [55.9, 28.9] };
const COPPER_LINES = ["clock", "carry", "done", "power"];

const chip = ([x, y], h, key) => `<g class="kc-chip" data-k="${key}">${range(h > 6 ? 8 : 4).map(i => `<path d="M${x - 3} ${(y - (h > 6 ? 4.445 : 1.905) + i * 1.27).toFixed(2)}h6"/>`).join("")}<rect x="${x - 1.95}" y="${y - h / 2}" width="3.9" height="${h}"/></g>`;

export function boardSvg(on = {}) {
  const lit = key => on[key] ? " is-on" : "";
  const { parts, windows, small } = BACK;
  const [bx, by] = parts.U4;
  const [sx, sy] = parts.SW1;
  return `<svg class="kc-board-svg" viewBox="-1 -1 ${BOARD.width + 2} ${BOARD.height + 2}" role="img" aria-label="Drawing of the back of the keychain, placed from the board file: button SW1, coin cell, timer U1, counters U2 and U3, transistor Q1, and LEDs D1 to D5 around the edge.">
<defs><radialGradient id="kc-glow"><stop offset="0" stop-color="#ffd84a" stop-opacity=".95"/><stop offset=".3" stop-color="#ffc62e" stop-opacity=".55"/><stop offset="1" stop-color="#ffc62e" stop-opacity="0"/></radialGradient></defs>
<path class="kc-mask" fill-rule="evenodd" d="${BACK.outline}M${BACK.hole[0] - 2.25} ${BACK.hole[1]}a2.25 2.25 0 1 0 4.5 0a2.25 2.25 0 1 0 -4.5 0Z"/>
<path class="kc-copper" d="${BACK.traces}"/>
${COPPER_LINES.map(k => `<path class="kc-net kc-net--${k}${lit(k)}" data-k="${k}" d="${BACK.nets[k]}"/>`).join("")}
${small.map(([x, y, up]) => { const [w, h] = up ? [1.25, 2] : [2, 1.25]; return `<rect class="kc-small" x="${(x - w / 2).toFixed(2)}" y="${(y - h / 2).toFixed(2)}" width="${w}" height="${h}"/>`; }).join("")}
<circle class="kc-cell" cx="${bx}" cy="${by}" r="10"/><text class="kc-cell-text" x="${bx}" y="${by + 1.2}">3 V</text>
${chip(parts.U1, 4.9, "u1").replace('class="kc-chip"', `class="kc-chip${lit("u1")}"`)}${chip(parts.U2, 9.9, "")}${chip(parts.U3, 9.9, "")}
<rect class="kc-q1${lit("q1")}" data-k="q1" x="${parts.Q1[0] - 1.45}" y="${parts.Q1[1] - .8}" width="2.9" height="1.6"/>
${range(5, 1).map(i => { const [x, y] = windows[`D${i}`]; const [lx, ly] = parts[`D${i}`]; const [w, h] = i === 3 ? [1.1, 3.2] : [3.2, 1.1]; return `<rect class="kc-lamp-body" x="${lx - w / 2}" y="${ly - h / 2}" width="${w}" height="${h}"/><circle class="kc-window" cx="${x}" cy="${y}" r="2"/><g class="kc-light${lit(`led-${i}`)}" data-k="led-${i}"><circle cx="${x}" cy="${y}" r="7.5" fill="url(#kc-glow)"/><circle class="kc-light-core" cx="${x}" cy="${y}" r="2"/></g>`; }).join("")}
<g class="kc-sw${lit("press")}" data-k="press" data-sw><rect x="${sx - 6}" y="${sy - 6}" width="12" height="12"/><rect class="kc-sw-plate" x="${sx - 4.9}" y="${sy - 4.9}" width="9.8" height="9.8"/><circle class="kc-sw-cap" cx="${sx}" cy="${sy}" r="3.5"/><circle class="kc-sw-hit" cx="${sx}" cy="${sy}" r="9.5"/></g>
<g class="kc-refs">${Object.entries(LABEL_AT).map(([name, [x, y]]) => `<text x="${x}" y="${y}">${name}</text>`).join("")}</g>
</svg>`;
}

const cell = (x, y, w, h, key, text, on) => `<g class="kc-count${on[key] ? " is-on" : ""}${key[1] === "3" ? " kc-count--loops" : ""}" data-k="${key}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/><text x="${x + w / 2}" y="${y + h / 2 + 4}">${text}</text></g>`;

export function logicSvg(on = {}, text = {}) {
  const cls = (base, key) => `class="${base}${on[key] ? " is-on" : ""}" data-k="${key}"`;
  return `<svg class="kc-logic-svg" viewBox="0 0 362 312" role="img" aria-label="Signal path. Timer U1 clocks counter U2. U2 lights LEDs D1 to D5 from outputs Q1 to Q5, and its carry clocks counter U3. U3 output Q9 is the done line. It turns off transistor Q1, which feeds power to U1, and through diode D6 it holds U2 at Q0. Button SW1 resets both counters.">
<path ${cls("kc-wire kc-wire--power", "power")} d="M50 190V124"/>
<path ${cls("kc-wire", "clock")} d="M112 87H160"/>
<path ${cls("kc-wire kc-wire--carry", "carry")} d="M300 124V190"/><path ${cls("kc-tip kc-tip--carry", "carry")} d="m296 183 4 7 4-7z"/>
<path ${cls("kc-tip", "clock")} d="m153 83 7 4-7 4z"/>
<path ${cls("kc-tip kc-tip--power", "power")} d="m46 131 4-7 4 7z"/>
<path ${cls("kc-wire kc-wire--done", "done")} d="M73 232H136V268H336V238M136 232V157H184V124"/>
<path ${cls("kc-diode", "done")} d="m131 200 5-9 5 9zM131 190h10"/>
<path ${cls("kc-wire kc-wire--reset", "reset")} d="M346 87H355V298H330M355 214H346"/>
<rect class="kc-box" x="8" y="50" width="104" height="74"/>
<text class="kc-name" x="17" y="68">U1</text><text x="37" y="68">555 timer</text>
<path ${cls("kc-wave", "power")} d="M18 96h7V80h13v16h12V80h13v16h12V80h13v16h12"/>
<text class="kc-state" x="17" y="115" data-t="u1">${text.u1 ?? ""}</text>
<rect class="kc-box" x="160" y="50" width="186" height="74"/>
${range(5, 1).map(i => `<path ${cls("kc-wire kc-wire--led", `led-${i}`)} d="M${179 + i * 30} 56V34"/><circle ${cls("kc-lamp", `led-${i}`)} cx="${179 + i * 30}" cy="26" r="8"/><text class="kc-mid" x="${179 + i * 30}" y="12">D${i}</text>`).join("")}
${range(6).map(i => cell(165.5 + i * 30, 56, 27, 22, `u2-${i}`, `Q${i}`, on)).join("")}
<text class="kc-name" x="168" y="96">U2</text><text x="189" y="96">counts pulses</text><text class="kc-soft" x="168" y="114">Q6 resets it to Q0</text>
<text class="kc-soft" x="116" y="78">pulse</text>
<text class="kc-soft" x="307" y="161">carry</text>
<text class="kc-soft" x="56" y="161">power</text>
<text class="kc-soft" x="143" y="175">keeps LEDs off</text>
<rect class="kc-box" x="160" y="190" width="186" height="56"/>
<text class="kc-name" x="168" y="206">U3</text><text x="189" y="206">counts loops</text>
${range(10).map(i => cell(164 + i * 18, 214, 16.4, 24, `u3-${i}`, i === 9 ? "9" : i, on)).join("")}
<text class="kc-soft" x="143" y="284">done</text>
<rect class="kc-box" x="8" y="190" width="104" height="84"/>
<text class="kc-name" x="17" y="207">Q1</text><text class="kc-state" x="17" y="266" data-t="q1">${text.q1 ?? ""}</text>
<path class="kc-bar" d="M72 214v36"/>
<path ${cls("kc-wire kc-wire--power", "q1")} d="M50 290V260L72 242M72 222L50 206V190"/><path ${cls("kc-tip kc-tip--power", "q1")} d="m69 244-9 2 5 6z"/>
<text class="kc-soft" x="42" y="304">3 V coin cell</text>
<g ${cls("kc-push", "press")}><path d="M330 298h-6M296 298h8"/><circle cx="321" cy="298" r="2.5"/><circle cx="306" cy="298" r="2.5"/><path class="kc-push-bar" d="M303 291h21M313.5 291v-5"/></g>
<text class="kc-soft kc-end" x="290" y="302">SW1 resets both</text>
</svg>`;
}

/** The picture and its readouts. `controls` is false for the build-time version. */
export function stageMarkup(s, { event, note = "" } = {}) {
  const on = flags(s, event);
  const text = labels(s);
  return `<div class="kc-stage">
<div class="kc-board">${boardSvg(on)}</div>
<dl class="kc-read"><div><dt>Pulse</dt><dd class="demo-value" data-t="pulse">${text.pulse}</dd></div><div><dt>Loop</dt><dd class="demo-value" data-t="loop">${text.loop}</dd></div><div><dt>Time</dt><dd class="demo-value" data-t="time">${text.time}</dd></div></dl>
<div class="kc-logic">${logicSvg(on, text)}</div>
</div>
<p class="demo-status kc-note" data-note>${note}</p>`;
}

export const controlsMarkup = () => `<div class="kc-run">
<button type="button" class="demo-button demo-button--primary" data-press>Press the button</button>
<button type="button" class="demo-button" data-step>Next pulse</button>
<button type="button" class="demo-button" data-last>Skip to last loop</button>
<button type="button" class="demo-button demo-button--quiet" data-reset>Reset</button>
</div>
<p class="sr-only" role="status" data-live></p>`;
