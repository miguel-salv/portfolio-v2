import { createLoop } from "../platform.js";
import { MISSES, OPENING, WEIGHTS, byteMeanings, evaluate, phrase, resultText, robotDid, waitingText } from "./link.js";
import { VIEW, ghostMarkup, poseAt, sceneAttributes } from "./scene.js";
import { bitLabel, panelMarkup } from "./view.js";

const SEND_MS = 800;
const ACT_MS = 1100;

export function mount(frame) {
  const state = { command: OPENING.command, flips: [...OPENING.flips] };
  let result = evaluate(state);
  let phase = "ready"; // ready, sending, acting, done
  let clock = 0;
  let paused = false;

  frame.innerHTML = panelMarkup(state, { interactive: true });
  const panel = frame.querySelector(".robot-link");
  const $ = (selector) => panel.querySelector(selector);
  const $$ = (selector) => [...panel.querySelectorAll(selector)];
  const bits = $$("[data-byte]");
  const verdict = $("[data-verdict]"), rows = $$("[data-row]");
  const gone = $("[data-gone]");
  const parts = { robot: $("[data-robot]"), left: $("[data-left]"), right: $("[data-right]"), bottle: $("[data-bottle]") };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const on = (target, type, handler) => target.addEventListener(type, handler, { signal: events.signal });

  const loop = createLoop((dt) => {
    clock += dt;
    if (phase === "sending" && clock >= SEND_MS) arrive();
    else if (phase === "acting" && clock >= ACT_MS) finish();
  }, { render: draw });

  function setPhase(next) {
    phase = next;
    clock = 0;
    const moving = phase === "sending" || phase === "acting";
    if (moving && !paused) loop.start(); else loop.stop();
  }

  function draw() {
    // Each byte lights up as it goes out.
    rows.forEach((row, i) => row.classList.toggle("is-sending", phase === "sending" && Math.floor(clock / SEND_MS * rows.length) === i));
    const acted = phase === "acting" ? clock / ACT_MS : phase === "done" ? 1 : 0;
    const pose = poseAt(state.command, result.action, acted);
    const at = sceneAttributes(pose);
    gone.hidden = pose.x < VIEW.width + 50;
    for (const [name, element] of Object.entries(parts)) element.setAttribute("transform", at[name]);
  }

  function say(text, tone, title) {
    if (tone) verdict.dataset.tone = tone; else delete verdict.dataset.tone;
    const strong = title ? Object.assign(document.createElement("strong"), { textContent: `${title}.` }) : null;
    verdict.replaceChildren(...(strong ? [strong, " "] : []), text);
  }

  // Any edit takes back what was sent, so the picture never shows a stale result.
  function update() {
    result = evaluate(state);
    const { bytes, asked } = result;
    const meanings = byteMeanings(bytes);
    setPhase("ready");
    for (const button of $$("[data-command]")) button.setAttribute("aria-pressed", String(button.dataset.command === state.command));
    $("[data-ghost]").innerHTML = ghostMarkup(state.command, asked);
    $$("[data-meaning]").forEach((item, i) => { item.textContent = meanings[i]; });
    for (const bit of bits) {
      const byte = Number(bit.dataset.byte), weight = WEIGHTS[bit.dataset.column];
      const value = bytes[byte] & weight ? 1 : 0, flipped = Boolean(state.flips[byte] & weight);
      bit.textContent = value;
      bit.dataset.value = value;
      bit.classList.toggle("is-flipped", flipped);
      bit.setAttribute("aria-label", bitLabel(byte, weight, value, flipped));
    }
    $$("[data-parity]").forEach((cell, column) => {
      const odd = Boolean(result.check.odd & WEIGHTS[column]);
      cell.textContent = odd ? "odd" : "even";
      cell.classList.toggle("is-odd", odd);
    });
    $("[data-asked]").textContent = phrase(asked);
    $("[data-did]").textContent = "waiting";
    say(waitingText(result));
    draw();
  }

  function send() {
    $("[data-did]").textContent = "waiting";
    if (reduce.matches) { arrive(); return; }
    say("Sending…");
    setPhase("sending");
    draw();
  }

  function arrive() {
    const { tone, title, text } = resultText(result);
    say(text, tone, title);
    $("[data-did]").textContent = robotDid(result);
    if (result.action && result.action.kind !== "stop" && !reduce.matches) { setPhase("acting"); draw(); }
    else finish();
  }

  function finish() {
    setPhase("done");
    draw();
  }

  function flip(byte, weight) {
    state.flips[byte] ^= weight;
    update();
  }

  function focusBit(byte, column) {
    const next = bits[byte * 8 + column];
    for (const bit of bits) bit.tabIndex = bit === next ? 0 : -1;
    next.focus();
  }

  on(panel, "click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.byte) {
      for (const bit of bits) bit.tabIndex = bit === button ? 0 : -1;
      flip(Number(button.dataset.byte), WEIGHTS[button.dataset.column]);
    } else if (button.dataset.command) {
      state.command = button.dataset.command;
      state.flips = [0, 0, 0, 0];
      update();
    } else if ("send" in button.dataset) send();
    else if ("miss" in button.dataset) {
      state.flips = [...MISSES[state.command]];
      update();
      send();
    } else if ("reset" in button.dataset) {
      state.command = OPENING.command;
      state.flips = [0, 0, 0, 0];
      update();
    }
  });

  on(panel, "keydown", (event) => {
    const bit = event.target.closest("[data-byte]");
    if (!bit || event.metaKey || event.ctrlKey || event.altKey) return;
    let byte = Number(bit.dataset.byte), column = Number(bit.dataset.column);
    if (event.key === "ArrowLeft") column -= 1;
    else if (event.key === "ArrowRight") column += 1;
    else if (event.key === "ArrowUp") byte -= 1;
    else if (event.key === "ArrowDown") byte += 1;
    else if (event.key === "Home") column = 0;
    else if (event.key === "End") column = 7;
    else return;
    event.preventDefault();
    focusBit(Math.max(0, Math.min(3, byte)), Math.max(0, Math.min(7, column)));
  });

  return {
    pause() { paused = true; loop.stop(); },
    resume() {
      paused = false;
      if (phase === "sending" || phase === "acting") loop.start();
    },
    destroy() { events.abort(); loop.stop(); },
  };
}
