import { createLoop } from "../platform.js";
import { advance, createChase, levels, press, release, step } from "./model.js";
import { controlsMarkup, flags, stageMarkup } from "./stage.js";

const TAP_MS = 120;
const OFF_NOTE = "Off. The orange wire from U3 is holding Q1 off, so the timer has no power.";

export function mount(frame) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController();
  const { signal } = abort;
  const s = createChase();
  // It runs in real time after a press, and waits once you step through it.
  let paused = calm.matches;
  let event = null;
  let visible = true;
  let tapTimer = 0;
  let lastUp = -Infinity;

  const root = document.createElement("div");
  root.className = "demo-panel kc";
  root.innerHTML = stageMarkup(s) + controlsMarkup(OFF_NOTE);
  frame.append(root);

  const find = name => root.querySelector(`[data-${name}]`);
  const pressButton = find("press");
  const stepButton = find("step");
  const note = find("note");
  const live = find("live");
  const lit = [...root.querySelectorAll("[data-k]")].filter(node => node.dataset.k);
  const loop = createLoop(tick);

  function say(text, aloud = true) {
    if (note.textContent !== text) note.textContent = text;
    if (aloud) live.textContent = text;
  }

  function paint() {
    const on = flags(s, event);
    for (const node of lit) node.classList.toggle("is-on", Boolean(on[node.dataset.k]));
  }

  /* What the last pulse did, in words. */
  function explain() {
    const n = `Pulse ${s.pulses}.`;
    if (event === "led") return `${n} The timer, U1, moves U2 on, and U2 lights D${s.u2}.`;
    if (event === "done") return `${n} U3 has counted nine loops, so it turns off Q1 and the timer loses power.`;
    return `${n} U2 starts over, and the wire to U3 lights up. That is loop ${s.u3} of 9.`;
  }

  const RUNNING = "On. Blue wires carry the pulse and power. Yellow goes to the light that’s on.";

  function react(events) {
    if (!events.length) return;
    event = events.at(-1);
    // Edges that land while SW1 holds the counters in reset change nothing.
    if (event === "ignored") return;
    if (paused || event === "done") say(explain());
  }

  function tick(dt) {
    react(advance(s, dt));
    paint();
    sync();
  }

  function sync() {
    if (visible && !paused && (s.pressed || levels(s).power)) loop.start();
    else loop.stop();
  }

  function setPaused(next) {
    paused = next;
    paint();
    sync();
  }

  function down() {
    if (s.pressed) return;
    if (!calm.matches) paused = false;
    window.clearTimeout(tapTimer);
    event = null;
    press(s);
    say("Button down. The lights start when you let go.", false);
    paint();
    sync();
  }

  function up() {
    if (!s.pressed) return;
    window.clearTimeout(tapTimer);
    lastUp = performance.now();
    release(s);
    say(paused ? "On. The next pulse lights D1." : RUNNING);
    paint();
    sync();
  }

  function stepOnce() {
    // From off, this presses the button first, then takes the first pulse.
    if (!levels(s).power) {
      press(s);
      release(s);
    }
    const result = step(s);
    if (result) react([result]);
    paint();
  }

  const on = (target, type, handler) => target.addEventListener(type, handler, { signal });

  for (const target of [pressButton, root.querySelector("[data-sw]")]) {
    on(target, "pointerdown", e => { if (e.button === 0) down(); });
    on(target, "contextmenu", e => { if (s.pressed) e.preventDefault(); });
  }
  on(window, "pointerup", up);
  on(window, "pointercancel", up);
  on(pressButton, "keydown", e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) down(); });
  on(pressButton, "keyup", e => { if (e.key === " " || e.key === "Enter") up(); });
  on(pressButton, "blur", up);
  // Assistive technology can send a click with no pointer or key events around it.
  on(pressButton, "click", () => {
    if (s.pressed || performance.now() - lastUp < 100) return;
    down();
    tapTimer = window.setTimeout(up, TAP_MS);
  });

  on(stepButton, "click", () => {
    setPaused(true);
    stepOnce();
  });
  on(calm, "change", () => { if (calm.matches) setPaused(true); });

  paint();

  return {
    pause() { visible = false; up(); loop.stop(); },
    resume() { visible = true; sync(); },
    destroy() { visible = false; window.clearTimeout(tapTimer); loop.stop(); abort.abort(); root.remove(); },
  };
}
