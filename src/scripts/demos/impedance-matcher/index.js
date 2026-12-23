import { createState, S_HOME, S_MENU, S_METRICS, MODE_AUTO, DISPLAY_THROTTLE_AUTO_HOME_MS, syncMotorDeg } from "./state.js";
import { createDisplay, hitTestTouch } from "./display.js";
import { matchingTick } from "./matcher.js";
import { handleInput, bindInput, applyTouchHit } from "./input.js";
import { ENTER } from "../matcher-tune/model.js";

const TICK_MS = 100;

export function mount(frame) {
  frame.innerHTML = `<div class="demo-panel oled-demo">
    <canvas role="img" aria-label="Simulated matcher display"></canvas>
    <dl class="oled-readout"><div><dt>VSWR</dt><dd></dd></div><div><dt>Motor 1</dt><dd></dd></div><div><dt>Motor 2</dt><dd></dd></div></dl>
    <div class="demo-controls" role="group" aria-label="Control knob">
      <button type="button" class="demo-button" data-knob="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3"/></svg>Turn left</button>
      <button type="button" class="demo-button demo-button--primary" data-knob="0">Press</button>
      <button type="button" class="demo-button" data-knob="1">Turn right<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 4 4-4 4M20 9h-9a6 6 0 0 0 0 12h3"/></svg></button>
    </div>
    <p class="sr-only" role="status"></p>
  </div>`;
  const canvas = frame.querySelector("canvas"), live = frame.querySelector("[role=status]");
  const [vswrOut, ...motorOut] = frame.querySelectorAll("dd");
  const listeners = new AbortController();
  const { signal } = listeners;

  const state = createState();
  state.motor1_pos = Math.PI / 2; // both shafts start centred, as homing leaves them
  state.motor2_pos = 0.15;
  syncMotorDeg(state);
  const display = createDisplay(canvas);
  let timer = 0, lastDraw = 0;

  function readout() {
    vswrOut.textContent = state.lastVSWR.toFixed(state.lastVSWR > 10 ? 1 : 3);
    motorOut[0].textContent = `${state.motor1Pos}°`;
    motorOut[1].textContent = `${state.motor2Pos}°`;
  }

  function draw() {
    display.render(state);
    lastDraw = Date.now();
    readout();
  }

  function announce() {
    const screen = state.state === S_MENU ? `settings, row ${state.menuSel + 1}` : state.state === S_METRICS ? "advanced metrics" : `home, ${state.homeSel ? "Settings" : "transmit"} selected`;
    live.textContent = `Display: ${screen}. ${state.opMode === MODE_AUTO ? "Automatic" : "Manual"}, transmit ${state.radioTX ? "on" : "off"}, VSWR ${state.lastVSWR.toFixed(2)}, motors at ${state.motor1Pos} and ${state.motor2Pos} degrees.`;
  }

  function tick() {
    matchingTick(state);
    // The shared model tunes until 1.0005. The firmware stops at 1.2.
    if (state.radioTX && state.lastVSWR < ENTER) state.atMatch = true;
    // The firmware refreshes these two screens every 300 ms so drawing never holds up matching.
    const slow = state.opMode === MODE_AUTO && (state.state === S_HOME || state.state === S_METRICS);
    if (!slow || Date.now() - lastDraw >= DISPLAY_THROTTLE_AUTO_HOME_MS) draw();
  }

  function onInput(deltaOrHit, pressed) {
    if (typeof deltaOrHit === "object") applyTouchHit(state, deltaOrHit);
    else handleInput(state, deltaOrHit, pressed);
    if (!state.radioTX) matchingTick(state), state.lastVSWR = 99;
    draw();
    announce();
  }

  bindInput(frame, canvas, onInput, {
    signal,
    isVerticalNav: () => state.state === S_MENU && !state.menuEditingMotor,
    isWheelEnabled: () => false, // the page keeps the wheel; the knob buttons turn the knob
    resolveTouch: (x, y) => hitTestTouch(state, x, y),
  });
  frame.querySelectorAll("[data-knob]").forEach(button => button.addEventListener("click", () => {
    const turn = Number(button.dataset.knob);
    onInput(turn, turn === 0);
  }, { signal }));

  matchingTick(state);
  draw();
  const start = () => { timer ||= window.setInterval(tick, TICK_MS); };
  const stop = () => { window.clearInterval(timer); timer = 0; };
  return { pause: stop, resume: start, destroy() { stop(); listeners.abort(); } };
}
