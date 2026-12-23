import { FRONT, NODES, PI, REAR, busName, outcome, wire, wireName, NAMES } from "./drive-by-wire/topology.js";
import { TIMEOUT_JITTER, TIMEOUT_MIN, createSim } from "./drive-by-wire/sim.js";
import { benchCase, describe, summary } from "./drive-by-wire/words.js";
import { demo } from "./drive-by-wire/markup.js";
import { mountPhotoInspection } from "../photo-inspection.js";

const AT_REST = 1 / 2;   // simulated ms per real ms
const FAULT = 1 / 30;    // while the controllers work out what happened
const WAITING = 1 / 8;   // for the slower steps after that
const FAULT_MS = 120;

const ACTS = {
  [FRONT]: { normal: "Steering live", error: "Steering held", isolated: "Steering held" },
  [REAR]: { normal: "Motor live", error: "Motor braked", isolated: "Motor braked" },
  [PI]: { normal: "Sending commands", error: "Warning light on", isolated: "Warning light on" },
};
const STATES = { normal: "Normal", error: "System error", isolated: "Cut off", stopped: "Stopped" };
export function mount(frame) {
  const doc = frame.ownerDocument;
  const root = doc.createElement("div");
  root.className = "dbw demo-panel";
  root.innerHTML = demo();
  frame.appendChild(root);

  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const controller = new AbortController();
  const on = (element, type, run) => element.addEventListener(type, run, { signal: controller.signal });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  const data = (element, key, value) => { if (element.dataset[key] !== String(value)) element.dataset[key] = value; };

  const net = $("[data-net]");
  const dots = $("[data-dots]");
  const bench = $("[data-bench]");
  const cards = Object.fromEntries(NODES.map((node) => {
    const card = $(`[data-card="${node}"]`);
    return [node, { card, role: card.querySelector("[data-role]"), state: card.querySelector("[data-state]"), line: card.querySelector("[data-line]"), wait: card.querySelector(".dbw-wait"), lamp: card.querySelector(".dbw-lamp") }];
  }));
  const photos = Object.fromEntries([...(doc.getElementById("drive-by-wire-photos")?.content.querySelectorAll("[data-case]") ?? [])]
    .map((figure) => [figure.dataset.case, doc.importNode(figure, true)]));

  let sim;
  let paused = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let owed = 0;            // simulated ms not yet run
  let speed = AT_REST;
  let waiting = false;     // a change is still working its way through
  let references = 0;
  let shownCase = "";
  let scriptTimer = 0;
  let stopInspection = () => {};

  const facts = () => ({ pulled: sim.pulled, alive: sim.alive, leader: sim.leader(), takeover: sim.takeover, recovered: sim.recovered, lampsOff: sim.lampMode(FRONT) === "off" });

  /* ---- words and evidence ---- */

  function showResult() {
    waiting = false;
    const result = describe(facts());
    data(root, "tone", result.tone);
    text($("[data-headline]"), result.headline);
    text($("[data-detail]"), result.detail);
    text($("[data-summary]"), summary(facts()));
    showBench(benchCase(facts()));
  }

  function showBench(key) {
    if (key === shownCase) return;
    shownCase = key;
    stopInspection();
    stopInspection = () => {};
    bench.hidden = !photos[key];
    bench.replaceChildren();
    if (!photos[key]) return;
    const label = doc.createElement("p");
    label.className = "dbw-label";
    label.textContent = "The same fault on the bench";
    bench.append(label, photos[key]);
    stopInspection = mountPhotoInspection(bench);
  }

  function changed(detail) {
    waiting = true;
    speed = FAULT;
    owed = 0;
    data(root, "tone", "waiting");
    text($("[data-headline]"), sim.latest);
    text($("[data-detail]"), detail);
    wake();
  }

  /* ---- actions ---- */

  function toggle(node, bus) {
    sim.toggleWire(node, bus);
    changed(sim.pulled & wire(node, bus)
      ? "Nobody has noticed yet. A bus counts as lost after 60 ms of silence."
      : "The next heartbeat shows that the wire is back.");
  }
  function setPi(running) {
    sim.setPi(running);
    changed(running ? "It listens first, then fetches the log entries it missed." : "Its time references have stopped. The others wait 60 to 99 ms before acting.");
  }
  function start(leader) {
    clearTimeout(scriptTimer);
    sim = createSim({ seed: Math.floor(Math.random() * 2 ** 31) + 1, leader });
    sim.advance(1100 + Math.floor(Math.random() * 20));
    speed = AT_REST;
    owed = 0;
    paused = false;
    dots.replaceChildren();
    showResult();
  }
  const stopScript = () => clearTimeout(scriptTimer);

  for (const button of $$(".dbw-pull")) on(button, "click", () => { stopScript(); toggle(Number(button.dataset.node), Number(button.dataset.bus)); });
  on($("[data-pi]"), "click", () => { stopScript(); setPi(!sim.alive[PI]); });
  on($('[data-test="wires"]'), "click", () => {
    start(FRONT); // the front STM32 was leading when this was measured
    toggle(FRONT, 1);
    scriptTimer = setTimeout(() => toggle(REAR, 0), 900);
  });
  on($("[data-reset]"), "click", () => { start(PI); wake(); });
  on($("[data-pause]"), "click", () => {
    paused = !paused;
    for (const dot of dots.children) for (const motion of dot.getAnimations()) paused ? motion.pause() : motion.play();
    if (paused) rest(); else wake();
    render();
  });
  /* ---- drawing ---- */

  function drawRoute() {
    const leading = sim.leader();
    const active = new Set();
    const spans = [[], []];
    const column = { [FRONT]: 0, [PI]: 1, [REAR]: 2 };
    const use = (bus, ...nodes) => { for (const node of nodes) { active.add(`${node}${busName(bus)}`); spans[bus].push(column[node]); } };
    if (leading) for (const node of NODES) {
      if (node === leading || !sim.alive[node]) continue;
      const path = sim.referenceRoute(leading, node);
      if (!path) continue;
      if (path.relay) { use(path.bus, leading, path.relay); use(1 - path.bus, path.relay, node); }
      else use(path.bus, leading, node);
    }
    const { silent } = outcome(sim.pulled, sim.alive);
    for (const zone of $$("[data-wire]")) {
      const id = zone.dataset.wire;
      const out = Boolean(sim.pulled & wire(Number(id[0]), id[1] === "A" ? 0 : 1));
      data(zone, "state", out ? "out" : active.has(id) ? "active" : !sim.alive[id[0]] || silent.includes(id) ? "silent" : "in");
      const button = zone.firstElementChild;
      if (button.getAttribute("aria-pressed") !== String(out)) button.setAttribute("aria-pressed", String(out));
    }
    for (const bus of [0, 1]) {
      const rail = $(`[data-rail="${bus}"]`);
      const span = spans[bus];
      rail.style.left = span.length ? `${(Math.min(...span) * 2 + 1) / 6 * 100}%` : "50%";
      rail.style.right = span.length ? `${(5 - Math.max(...span) * 2) / 6 * 100}%` : "50%";
    }
  }

  function drawCards() {
    const leading = sim.leader();
    for (const node of NODES) {
      const view = cards[node];
      const model = sim.nodes[node];
      const alive = sim.alive[node];
      const state = alive ? model.state : "stopped";
      const contact = sim.inContact(node);
      const forwards = leading && NODES.some((other) => other !== leading && sim.alive[other] && sim.referenceRoute(leading, other)?.relay === node);
      const role = !alive ? "Off" : model.role === "leader" ? "Leader" : !contact ? "No leader" : forwards ? "Follower, relaying" : "Follower";
      data(view.card, "state", state);
      data(view.card, "role", role === "Leader" ? "leader" : forwards ? "relay" : "follower");
      text(view.role, role);
      text(view.state, alive ? `${STATES[state]}. ${ACTS[node][state]}.` : "Stopped.");
      const silence = sim.time - model.contact;
      const counting = alive && model.role !== "leader" && silence > 21 && silence <= TIMEOUT_MIN + TIMEOUT_JITTER;
      data(view.card, "waiting", counting);
      if (counting) {
        view.wait.style.setProperty("--silence", `${silence / (TIMEOUT_MIN + TIMEOUT_JITTER) * 100}%`);
        view.wait.style.setProperty("--limit", `${model.wait / (TIMEOUT_MIN + TIMEOUT_JITTER) * 100}%`);
        text(view.line, `Waits ${model.wait} ms`);
      } else text(view.line, "");
      if (!view.lamp) continue;
      const mode = sim.lampMode(node);
      data(view.lamp, "on", reduced.matches ? mode !== "off" : sim.lampOn(node));
    }
    const button = $("[data-pi]");
    text(button, sim.alive[PI] ? "Stop Pi" : "Restart Pi");
  }

  function render() {
    drawRoute();
    drawCards();
    const slow = speed < 0.06 ? "slowed 30×" : speed < 0.3 ? "slowed 8×" : "half speed";
    text($("[data-clock]"), paused ? "paused" : slow);
    data(root, "paused", paused);
    const pause = $("[data-pause]");
    const label = paused ? "Resume" : "Pause";
    if (pause.getAttribute("aria-label") !== label) pause.setAttribute("aria-label", label);
  }

  /* A dot follows each time reference while time is slow, and one in 50 otherwise. */
  function drawFrames(frames) {
    if (reduced.matches) return;
    for (const sent of frames) {
      references++;
      if (speed > 0.06 && references % 50) continue;
      if (dots.childElementCount > 8) continue;
      const box = net.getBoundingClientRect();
      const at = (node) => {
        const rect = cards[node].card.getBoundingClientRect();
        return { x: rect.left + rect.width / 2 - box.left, top: rect.top - box.top, bottom: rect.bottom - box.top };
      };
      const railY = [0, 1].map((bus) => { const rect = $(`[data-rail="${bus}"]`).getBoundingClientRect(); return rect.top + rect.height / 2 - box.top; });
      const leg = (from, to, bus) => {
        const edge = (node) => (bus === 0 ? at(node).top : at(node).bottom);
        return [[at(from).x, edge(from)], [at(from).x, railY[bus]], [at(to).x, railY[bus]], [at(to).x, edge(to)]];
      };
      for (const { to, bus, relay } of sent.sent) {
        if (relay) fly(leg(sent.from, relay, bus), leg(relay, to, 1 - bus));
        else fly(leg(sent.from, to, bus));
      }
    }
  }
  function fly(...legs) {
    const points = legs.flat();
    const lengths = points.map((point, i) => i === 0 ? 0 : Math.abs(point[0] - points[i - 1][0]) + Math.abs(point[1] - points[i - 1][1]));
    const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
    let run = 0;
    const steps = points.map(([x, y], i) => { run += lengths[i]; return { transform: `translate(${x}px, ${y}px)`, offset: Math.min(1, run / total) }; });
    const dot = doc.createElement("i");
    dots.append(dot);
    const motion = dot.animate(steps, { duration: 420 + (legs.length - 1) * 380, easing: "linear" });
    motion.onfinish = motion.oncancel = () => dot.remove();
    if (paused) motion.pause();
  }

  /* ---- time ---- */

  function tick(now) {
    raf = 0;
    const real = last ? Math.min(now - last, 100) : 16;
    last = now;
    const settled = sim.settled();
    const target = !waiting ? AT_REST : sim.since < FAULT_MS ? FAULT : settled ? AT_REST : WAITING;
    // Slowing is immediate; speeding up eases in.
    speed = target < speed ? target : speed * Math.pow(target / speed, Math.min(1, real / 260));
    owed += real * speed;
    const steps = Math.floor(owed);
    owed -= steps;
    if (steps) { sim.advance(steps); drawFrames(sim.takeFrames()); }
    if (waiting && ((settled && sim.since >= 60) || sim.since > 1500)) showResult();
    render();
    wake();
  }
  function wake() {
    if (raf || paused || !visible) { if (paused || !visible) last = 0; return; }
    raf = requestAnimationFrame(tick);
  }
  function rest() {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  start(PI);
  render();

  return {
    pause() { visible = false; rest(); },
    resume() { visible = true; wake(); },
    destroy() {
      visible = false;
      rest();
      stopScript();
      stopInspection();
      controller.abort();
      for (const dot of dots.children) for (const motion of dot.getAnimations?.() ?? []) motion.cancel();
      root.remove();
    },
  };
}
