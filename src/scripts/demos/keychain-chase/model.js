/* The keychain's logic, taken from the netlist in public/assets/projects/keychain/kicad.
   No DOM here. Part values are the schematic's; anything the schematic cannot give
   is named as an assumption. */

export const PARTS = { R1: 10e3, R2: 68e3, R3: 100e3, R9: 100e3, R10: 1e6, R11: 10e3, R21: 100e3, RLED: 470, C2: 1e-6, C4: 1e-6 };
export const SUPPLY_V = 3; // CR2032 nominal

/* LMC555 astable: C2 charges through R1 + R2 and discharges through R2. */
export const HIGH_MS = Math.LN2 * (PARTS.R1 + PARTS.R2) * PARTS.C2 * 1000;
export const LOW_MS = Math.LN2 * PARTS.R2 * PARTS.C2 * 1000;
export const PERIOD_MS = HIGH_MS + LOW_MS;
export const CLOCK_HZ = 1000 / PERIOD_MS;
// Assumes C2 is empty when power returns, so the first high runs from 0 V to 2/3 supply.
export const FIRST_HIGH_MS = Math.log(3) * (PARTS.R1 + PARTS.R2) * PARTS.C2 * 1000;

/* Releasing SW1 lets C4 charge through R9, so both resets let go a little late.
   Assumes a half-supply input threshold and 0.4 V across D8 at these tiny currents. */
const DIODE_V = 0.4;
const TAU_MS = PARTS.R9 * PARTS.C4 * 1000;
export const RESET_HOLD_MS = { U3: TAU_MS * Math.log(2), U2: TAU_MS * Math.log(SUPPLY_V / (SUPPLY_V / 2 + DIODE_V)) };

export const BEATS = 6; // U2 resets itself the moment Q6 goes high
export const LOOPS = 9; // U3 Q9 is the "done" signal
export const PULSES = BEATS * LOOPS;

export function createChase() {
  // The state a finished run leaves behind.
  const s = { pressed: false, sinceRelease: Infinity, u2: 0, u3: LOOPS, clock: false, left: 0, pulses: PULSES, elapsed: PULSES * PERIOD_MS };
  settle(s);
  return s;
}

/** Every level that follows directly from the state. */
export function levels(s) {
  const u3Reset = s.pressed || s.sinceRelease < RESET_HOLD_MS.U3;
  const done = s.u3 === LOOPS;
  const u2Reset = s.pressed || s.sinceRelease < RESET_HOLD_MS.U2 || done;
  // Q1 feeds the 555, so its power goes the moment the count is done.
  return { u3Reset, u2Reset, done, power: !done, led: s.u2 };
}

function settle(s) {
  const l = levels(s);
  if (l.u2Reset) s.u2 = 0;
  if (l.power && s.left <= 0) { s.clock = true; s.left = FIRST_HIGH_MS; }
  if (!l.power) { s.clock = false; s.left = 0; }
}

export function press(s) {
  s.pressed = true;
  s.u2 = 0;
  s.u3 = 0;
  s.pulses = 0;
  s.elapsed = 0;
  settle(s);
}

export function release(s) {
  if (!s.pressed) return;
  s.pressed = false;
  s.sinceRelease = 0;
}

/* One rising edge of CLK_OUT, as U2 and then U3 see it. */
function rise(s) {
  if (levels(s).u2Reset) return "ignored";
  s.pulses += 1;
  s.u2 += 1;
  if (s.u2 < BEATS) return "led";
  s.u2 = 0; // Q6 through D7. The carry output rises again here, and clocks U3.
  s.u3 += 1;
  settle(s);
  return levels(s).done ? "done" : "loop";
}

/** Run for `ms` of circuit time. With `untilRise`, stop at the first rising edge. */
export function advance(s, ms, untilRise = false) {
  const events = [];
  while (ms > 1e-9) {
    const l = levels(s);
    const hold = s.sinceRelease < RESET_HOLD_MS.U2 ? RESET_HOLD_MS.U2 - s.sinceRelease
      : s.sinceRelease < RESET_HOLD_MS.U3 ? RESET_HOLD_MS.U3 - s.sinceRelease : Infinity;
    const next = Math.min(ms, hold, l.power ? s.left : Infinity);
    if (!Number.isFinite(next)) break;
    ms -= next;
    if (!s.pressed) {
      s.sinceRelease = next === hold ? (hold + s.sinceRelease) : s.sinceRelease + next;
      if (l.power) s.elapsed += next;
    }
    if (!l.power) continue;
    s.left -= next;
    if (s.left > 1e-9) continue;
    s.clock = !s.clock;
    s.left = s.clock ? HIGH_MS : LOW_MS;
    if (s.clock) {
      events.push(rise(s));
      if (untilRise) break;
    }
  }
  return events;
}

/** The next pulse U2 can act on. Returns its event, or null if the 555 has no power. */
export function step(s) {
  if (!levels(s).power) return null;
  let event = "ignored";
  // At most a few edges can fall inside the reset hold.
  for (let i = 0; i < 4 && event === "ignored"; i++) {
    [event] = advance(s, 1000, true);
    if (levels(s).done || s.pressed) break;
  }
  return event;
}

/* Battery arithmetic, in mA, mAh and days. None of it is measured. */
const LED_MIN_VF = 1.8; // datasheet minimum, so this is the most the LED can draw
export const CELL_MAH = 225;
export const PRESSES_A_DAY = 5;
export const RUN_S = (PULSES * PERIOD_MS) / 1000;

const litShare = (BEATS - 1) / BEATS;
const highShare = HIGH_MS / PERIOD_MS;
export const CURRENT = {
  led: { mA: ((SUPPLY_V - LED_MIN_VF) / PARTS.RLED) * litShare * 1000, basis: "calculated" },
  u1: { mA: 0.15, basis: "datasheet" },
  timing: { mA: ((SUPPLY_V / PARTS.R1) * (1 - highShare) + (PARTS.C2 * SUPPLY_V / 3) * CLOCK_HZ) * 1000, basis: "calculated" },
  base: { mA: ((SUPPLY_V - 0.7) / PARTS.R11) * 1000, basis: "calculated" },
  pulldown: { mA: (SUPPLY_V / PARTS.R21) * highShare * 1000, basis: "calculated" },
  hold: { mA: ((SUPPLY_V - 0.5) / PARTS.R10) * 1000, basis: "calculated" },
  leakage: { mA: 0.002, basis: "assumed" },
};
const sum = (...names) => names.reduce((total, name) => total + CURRENT[name].mA, 0);
export const RUNNING_MA = sum("led", "u1", "timing", "base", "pulldown");
export const OFF_MA = sum("hold", "leakage");
// If only D6 stopped the LEDs, the 555 and its resistors would keep drawing.
export const BYPASSED_MA = OFF_MA + sum("u1", "timing", "pulldown");

/** Days from one cell. `shutoff` is "built" as on the board, "bypass" with the 555 left
    running after the LEDs stop, or "none" for a chase that never ends. */
export function batteryDays(shutoff = "built") {
  if (shutoff === "none") return CELL_MAH / (RUNNING_MA * 24);
  const presses = (RUNNING_MA * RUN_S * PRESSES_A_DAY) / 3600;
  return CELL_MAH / (presses + (shutoff === "bypass" ? BYPASSED_MA : OFF_MA) * 24);
}
