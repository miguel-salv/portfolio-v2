import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BACK, FRONT } from "../src/scripts/demos/keychain-chase/board.js";
import * as model from "../src/scripts/demos/keychain-chase/model.js";
import { stageMarkup } from "../src/scripts/demos/keychain-chase/stage.js";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

/* A small s-expression reader, enough for a KiCad board. */
function parse(text) {
  const stack = [[]];
  for (const [, string, paren, atom] of text.matchAll(/"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)/g)) {
    if (paren === "(") stack.push([]);
    else if (paren === ")") { const node = stack.pop(); stack.at(-1).push(node); }
    else stack.at(-1).push(string ?? atom);
  }
  return stack[0][0];
}
const all = (node, key) => node.filter(child => Array.isArray(child) && child[0] === key);
const board = parse(await read("public/assets/projects/keychain/kicad/kirby-committed.kicad_pcb"));
const nets = new Map();
const parts = new Map();
for (const footprint of all(board, "footprint")) {
  const props = Object.fromEntries(all(footprint, "property").map(p => [p[1], p[2]]));
  const [, x, y, turn = 0] = all(footprint, "at")[0].map((v, i) => i ? Number(v) : v);
  parts.set(props.Reference, { value: props.Value, x, y, turn, layer: all(footprint, "layer")[0][1] });
  for (const pad of all(footprint, "pad")) {
    const net = all(pad, "net")[0]?.at(-1);
    if (net) nets.set(net, (nets.get(net) ?? new Set()).add(`${props.Reference}.${pad[1]}`));
  }
}
const joined = (...pins) => [...nets.values()].some(net => pins.every(pin => net.has(pin)));

test("the board is wired the way the model assumes", () => {
  assert.ok(joined("U1.3", "R17.1") && joined("R17.2", "U2.14"), "555 output clocks U2 through a jumper");
  assert.deepEqual([...nets.get("unconnected-(U2-Q0-Pad3)")], ["U2.3"], "U2 Q0 drives nothing");
  // 4017 pins for Q1 to Q5 are 2, 4, 7, 10 and 1.
  [2, 4, 7, 10, 1].forEach((pin, i) => {
    assert.ok(joined(`U2.${pin}`, `R${12 + i}.1`) && joined(`R${12 + i}.2`, `R${4 + i}.1`) && joined(`R${4 + i}.2`, `D${i + 1}.2`), `Q${i + 1} lights D${i + 1}`);
  });
  assert.ok(joined("U2.5", "D7.2") && joined("D7.1", "D6.1", "R18.2", "U2.15", "R10.1"), "Q6, done and SW1 reset U2");
  assert.ok(joined("U2.12", "U3.14"), "U2 carry clocks U3");
  assert.ok(joined("U3.11", "U3.13", "D6.2", "R11.1") && joined("R11.2", "Q1.1", "R3.1"), "U3 Q9 is the done line");
  assert.ok(joined("Q1.3", "U1.8", "U1.4"), "Q1 feeds the 555");
  assert.ok(joined("SW1.2", "C4.2", "R9.1", "D8.2", "U3.15"), "SW1 resets U3, and U2 through D8");
});

test("part values and positions come from the board file", () => {
  const ohms = { "10k": 10e3, "68k": 68e3, "100k": 100e3, "1M": 1e6 };
  for (const name of ["R1", "R2", "R3", "R9", "R10", "R11", "R21"]) assert.equal(ohms[parts.get(name).value], model.PARTS[name], name);
  assert.equal(parts.get("C2").value, "1u");
  assert.equal(parts.get("C4").value, "1u");
  assert.equal([...parts].filter(([name, part]) => name.startsWith("R") && part.value === "0").length, 12, "twelve jumpers");
  assert.ok([...parts.values()].every(part => part.layer === "B.Cu"), "every part is on the back");
  assert.ok(all(board, "segment").every(line => all(line, "layer")[0][1] === "B.Cu"), "every trace is on the back");

  const edge = all(board, "gr_poly").find(shape => all(shape, "layer")[0][1] === "Edge.Cuts");
  const points = all(all(edge, "pts")[0], "xy").map(([, x, y]) => [Number(x), Number(y)]);
  const right = Math.max(...points.map(p => p[0]));
  const left = Math.min(...points.map(p => p[0]));
  const top = Math.min(...points.map(p => p[1]));
  for (const [name, [x, y]] of Object.entries(BACK.parts)) {
    assert.ok(Math.abs(right - parts.get(name).x - x) < .06 && Math.abs(parts.get(name).y - top - y) < .06, name);
  }
  // Each window is 2.5 mm from its LED, on both views of the board.
  for (let i = 1; i <= 5; i++) {
    const { x, y } = parts.get(`D${i}`);
    assert.ok(Math.abs(Math.hypot(right - x - BACK.windows[`D${i}`][0], y - top - BACK.windows[`D${i}`][1]) - 2.5) < .1);
    assert.ok(Math.abs(Math.hypot(x - left - FRONT.windows[i - 1][0], y - top - FRONT.windows[i - 1][1]) - 2.5) < .1);
  }
});

function start(holdMs = 120) {
  const s = model.createChase();
  model.press(s);
  model.advance(s, holdMs);
  model.release(s);
  return s;
}

test("one press runs 54 pulses, with a dark beat in each loop, then cuts the 555", () => {
  assert.ok(Math.abs(model.CLOCK_HZ - 9.88) < .01);
  for (const hold of [10, 120, 137, 900]) {
    const s = start(hold);
    const seen = [];
    let ms = 0;
    while (model.levels(s).power && ms < 9000) { if (model.advance(s, 1).some(e => e !== "ignored")) seen.push(s.u2); ms++; }
    assert.equal(s.pulses, 54);
    assert.deepEqual(seen, Array.from({ length: 9 }, () => [1, 2, 3, 4, 5, 0]).flat());
    assert.ok(ms > 5380 && ms < 5560, `${ms} ms`);
    assert.deepEqual([s.u3, s.clock, model.levels(s).led, model.step(s)], [9, false, 0, null]);
  }
});

test("frame size does not change the count", () => {
  for (const frame of [1, 7, 16.7, 250]) {
    const s = start();
    for (let i = 0; i < 9000 / frame; i++) model.advance(s, frame);
    assert.equal(s.pulses, 54);
  }
});

test("holding the button keeps the LEDs dark, and a press mid-run starts nine new loops", () => {
  const s = start();
  while (s.pulses < 22) model.step(s);
  model.press(s);
  model.advance(s, 700);
  assert.deepEqual([s.u2, s.u3, s.pulses, model.levels(s).power], [0, 0, 0, true]);
  model.release(s);
  let steps = 0;
  while (model.step(s) !== "done") steps++;
  assert.equal(steps + 1, 54);
});

test("the battery figures add up and stay labelled", async () => {
  const { CURRENT } = model;
  const running = CURRENT.led.mA + CURRENT.u1.mA + CURRENT.timing.mA + CURRENT.base.mA + CURRENT.pulldown.mA;
  assert.ok(Math.abs(running - model.RUNNING_MA) < 1e-9);
  assert.ok(Math.abs(CURRENT.hold.mA - .0025) < 1e-9);
  assert.equal(Math.round(model.batteryDays() / 365.25), 5);
  assert.equal(Math.round(model.batteryDays("bypass") / 7), 4);
  assert.equal(model.batteryDays("none").toFixed(1), "3.5");
  const page = await read("src/pages/project-keychain.astro");
  assert.match(page, /From the schematic and datasheets, I calculate about/);
  assert.match(page, /basis="Simulated from/);
});

test("the static picture and the section index match the page", async () => {
  const s = start();
  while (s.pulses < 21) model.step(s);
  const html = stageMarkup(s);
  assert.match(html, /class="kc-light is-on" data-k="led-3"/);
  assert.match(html, /class="kc-net kc-net--power is-on"/);
  assert.doesNotMatch(html, /kc-net--done is-on/);
  assert.doesNotMatch(html, /undefined|NaN/);
  const page = await read("src/pages/project-keychain.astro");
  const chapters = await read("src/data/chapters/keychain.ts");
  const sections = [...page.matchAll(/<ProjectSection id="([^"]+)" title="([^"]+)"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual([...chapters.matchAll(/id: "([^"]+)", title: "([^"]+)"/g)].map(m => [m[1], m[2]]), sections);
});
