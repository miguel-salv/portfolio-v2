import { createLoop } from "../platform.js";
import { LOOPS, PULSES, advance, createChase, levels, press, release, step } from "./model.js";
import { controlsMarkup, flags, labels, stageMarkup } from "./stage.js";

const TAP_MS = 120;
const OFF_NOTE = "Off. U3 has reached 9, so Q1 keeps the 555 unpowered.";

export function mount(frame) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController();
  const { signal } = abort;
  let s = createChase();
  // It runs in real time after a press, and waits once you step through it.
  let paused = calm.matches;
  let event = null;
  let visible = true;
  let tapTimer = 0;
  let lastUp = -Infinity;

  const root = document.createElement("div");
  root.className = "demo-panel kc";
  root.innerHTML = stageMarkup(s, { note: OFF_NOTE }) + controlsMarkup();
  frame.append(root);

  const find = name => root.querySelector(`[data-${name}]`);
  const pressButton = find("press");
  const stepButton = find("step");
  const note = find("note");
  const live = find("live");
  const lit = [...root.querySelectorAll("[data-k]")].filter(node => node.dataset.k);
  const texts = [...root.querySelectorAll("[data-t]")];
  const loop = createLoop(tick);

  function say(text, aloud = true) {
    if (note.textContent !== text) note.textContent = text;
    if (aloud) live.textContent = text;
  }

  function paint() {
    const on = flags(s, event);
    const words = labels(s);
    for (const node of lit) node.classList.toggle("is-on", Boolean(on[node.dataset.k]));
    for (const node of texts) if (node.textContent !== words[node.dataset.t]) node.textContent = words[node.dataset.t];
    root.dataset.paused = paused;
    stepButton.setAttribute("aria-disabled", String(!levels(s).power));
  }

  /* What the last pulse did, in words. */
  function explain() {
    const n = `Pulse ${s.pulses}.`;
    if (event === "led") return `${n} The 555 moves U2 to Q${s.u2}, which lights D${s.u2}.`;
    if (event === "done") return `${n} U3 reaches 9 and turns off Q1, so the 555 loses its power.`;
    return `${n} U2 starts over, with no LED lit for one beat. U3 counts ${s.u3}.`;
  }

  const RUNNING = `Running. Pulse ${PULSES} shuts it off.`;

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
    say("Button down. Both counters are held at zero, so the LEDs wait until you let go.", false);
    paint();
    sync();
  }

  function up() {
    if (!s.pressed) return;
    window.clearTimeout(tapTimer);
    lastUp = performance.now();
    release(s);
    say(paused ? "Both counters are at zero and the 555 has power. The next pulse lights D1." : RUNNING);
    paint();
    sync();
  }

  function stepOnce() {
    const result = step(s);
    if (!result) return say("No more pulses: the 555 has no power until someone presses the button.");
    react([result]);
    paint();
  }

  function lastLoop() {
    press(s);
    release(s);
    while (s.u3 < LOOPS - 1) step(s);
    event = "loop";
    setPaused(true);
    say("Pulse 48. U3 is on 8, one loop from the end. Step through the next six pulses.");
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

  on(root, "click", e => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button === stepButton) {
      setPaused(true);
      stepOnce();
    } else if ("last" in button.dataset) lastLoop();
    else if ("reset" in button.dataset) {
      window.clearTimeout(tapTimer);
      s = createChase();
      event = null;
      setPaused(calm.matches);
      say(OFF_NOTE);
    }
  });
  on(calm, "change", () => { if (calm.matches) setPaused(true); });

  paint();

  return {
    pause() { visible = false; up(); loop.stop(); },
    resume() { visible = true; sync(); },
    destroy() { visible = false; window.clearTimeout(tapTimer); loop.stop(); abort.abort(); root.remove(); },
  };
}
