import { createTuner, reflectedShare, firmwareMillis, toDeg, toRad, ENTER, EXIT, VIEW } from "./model.js";
import { anglesAt, contours, grid, here, place, trail } from "./map.js";
import { createLoop } from "../platform.js";

const MOVE_MS = 190; // slow enough to follow; the firmware takes about 60 ms
const SHIFT_MS = 420;

export const percent = vswr => {
  const share = reflectedShare(vswr) * 100;
  return share < 10 ? share.toFixed(1) : share.toFixed(0);
};
/** How blue a mark is: 0 at VSWR 3.5 and worse, 100 at a perfect match. */
const goodness = vswr => Math.round(Math.max(0, 1 - Math.log(vswr) / Math.log(3.5)) * 100);

export function mount(frame) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  frame.innerHTML = `<div class="demo-panel matcher-tune">
    <div class="tune-map">
      <span class="tune-axis tune-axis--2" aria-hidden="true"><i>30°</i>Capacitor 2<i>150°</i></span>
      <svg role="img"></svg>
      <span class="tune-axis tune-axis--1" aria-hidden="true"><i>30°</i>Capacitor 1<i>150°</i></span>
    </div>
    <div class="tune-reading">
      <p class="tune-number"><span>VSWR</span><strong class="demo-value"></strong></p>
      <p class="tune-power"><strong class="demo-value"></strong><span>of the power bounces back</span></p>
    </div>
    <div class="tune-knobs">
      ${[1, 2].map(n => `<label class="demo-range"><span>Capacitor ${n}</span><output></output><input type="range" min="${VIEW[0]}" max="${VIEW[1]}" step="0.5" data-axis="${n - 1}"></label>`).join("")}
    </div>
    <p class="demo-status tune-status" role="status"></p>
    <div class="tune-actions">
      <button type="button" class="demo-button demo-button--primary" data-auto></button>
      <button type="button" class="demo-button" data-change>Change the plasma</button>
      <button type="button" class="demo-button demo-button--quiet" data-reset>Start over</button>
    </div>
  </div>`;

  const $ = selector => frame.querySelector(selector);
  const svg = $("svg"), number = $(".tune-number strong"), power = $(".tune-power strong"), status = $(".tune-status");
  const panel = $(".matcher-tune"), auto = $("[data-auto]");
  const sliders = [...frame.querySelectorAll("[data-axis]")], outputs = [...frame.querySelectorAll("output")];
  const listeners = new AbortController();
  const on = (target, type, handler) => target.addEventListener(type, handler, { signal: listeners.signal });

  let tuner, controller, points, move, moved, shift, tally, searching, visible = true, size = 0;

  function say(words, tone = "") {
    if (status.textContent !== words) status.textContent = words;
    status.dataset.tone = tone;
  }

  function structure() {
    if (!size) return;
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.innerHTML = `${grid(size)}<g data-rings></g><path class="tune-trail"/><g data-marks></g><circle class="tune-here" r="7"/><g data-here></g><circle class="tune-grab" r="24"/>`;
    render();
  }

  function render() {
    const { vswr } = tuner;
    number.textContent = vswr < 10 ? vswr.toFixed(2) : vswr.toFixed(0);
    power.textContent = `${percent(vswr)}%`;
    panel.dataset.zone = vswr < ENTER ? "stop" : vswr > EXIT ? "tune" : "wait";
    sliders.forEach((slider, axis) => {
      const angle = toDeg(tuner.angles[axis]);
      slider.value = angle;
      outputs[axis].textContent = `${angle.toFixed(1)}°`;
      slider.setAttribute("aria-valuetext", `${angle.toFixed(0)} degrees, VSWR ${vswr.toFixed(2)}`);
    });
    if (!size) return;
    svg.setAttribute("aria-label", `Map of both capacitor angles. Now at ${toDeg(tuner.angles[0]).toFixed(0)} and ${toDeg(tuner.angles[1]).toFixed(0)} degrees. The best match is at ${toDeg(tuner.best[0]).toFixed(0)} and ${toDeg(tuner.best[1]).toFixed(0)} degrees.`);
    svg.querySelector("[data-rings]").innerHTML = contours(tuner.best, size);
    svg.querySelector(".tune-trail").setAttribute("d", trail([...points.map(point => point.angles), tuner.angles], size));
    svg.querySelector("[data-marks]").innerHTML = points.map(({ angles, vswr: then }) => {
      const [x, y] = place(angles, size);
      return `<circle class="tune-mark" cx="${x}" cy="${y}" r="3" style="--good:${goodness(then)}%"/>`;
    }).join("");
    const [x, y] = place(tuner.angles, size);
    svg.querySelectorAll(".tune-here, .tune-grab").forEach(dot => {
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
    });
    svg.querySelector("[data-here]").innerHTML = here(tuner.angles, tuner.best, size);
  }

  function remember() {
    const last = points.at(-1);
    if (last && Math.hypot(last.angles[0] - tuner.angles[0], last.angles[1] - tuner.angles[1]) < toRad(2)) return;
    points.push({ angles: [...tuner.angles], vswr: tuner.vswr });
    if (points.length > 160) points.shift();
  }

  function setController(running) {
    controller = running;
    auto.textContent = running ? "Take back control" : "Let the controller tune";
    if (!running) { finishMove(); searching = false; }
  }

  function finishMove() {
    if (!move) return;
    points.push({ angles: [...tuner.angles], vswr: tuner.vswr });
    move = null;
  }

  const value = () => tuner.vswr.toFixed(2);
  function saySearching() {
    say("The controller turns one capacitor. If VSWR fell, it keeps going; if it rose, it turns back. Then the other.");
  }

  function sayStopped() {
    const plural = tally.moves === 1 ? "" : "s";
    say(`Stopped at ${value()} after ${tally.moves} move${plural}, about ${(tally.ms / 1000).toFixed(1)} s at the firmware’s pace. ${tuner.vswr < 1.02 ? "Under" : "Perfect is 1.00, but under"} 1.2 is close enough.`, "ok");
  }

  /** Let the controller look at the present reading and decide. */
  function decide(changed) {
    const wasMatched = tuner.matched;
    tuner.handOver();
    searching = !tuner.matched;
    if (searching) {
      tally = { moves: 0, ms: 0 };
      points = [];
      remember();
      saySearching();
      if (still.matches) {
        let next;
        while ((next = tuner.move())) { tally.moves++; tally.ms += firmwareMillis(next); points.push({ angles: [...tuner.angles], vswr: tuner.vswr }); }
        searching = false;
        sayStopped();
      }
    } else if (tuner.vswr < ENTER) {
      say(changed ? `VSWR is ${value()}, still under 1.2. The controller has nothing to do.` : `VSWR is already ${value()}. Under 1.2 is close enough, so the motors stay still.`, "ok");
    } else {
      say(`VSWR rose to ${value()}. That is still under 1.4, so the controller ${wasMatched ? "leaves the motors alone" : "waits"}.`);
    }
    render();
    wake();
  }

  const loop = createLoop(dt => {
    if (shift) {
      shift.t = Math.min(1, shift.t + dt / SHIFT_MS);
      const eased = 1 - (1 - shift.t) ** 3;
      tuner.best = shift.to.map((to, axis) => shift.from[axis] + (to - shift.from[axis]) * eased);
      tuner.measure();
      if (shift.t === 1) { shift = null; settled(); }
      return;
    }
    if (!searching) return;
    if (!move) {
      const next = tuner.move();
      if (!next) { searching = false; sayStopped(); loop.stop(); return; }
      move = next;
      moved = 0;
      tally.moves++;
      tally.ms += firmwareMillis(next);
    }
    moved += dt / MOVE_MS;
    if (moved >= 1) finishMove();
  }, {
    render() {
      if (!move) return render();
      // Show the motor on its way; the reading changes when it gets there.
      const { angles, vswr } = tuner, t = Math.min(1, moved * 1.4), eased = 1 - (1 - t) ** 2;
      tuner.angles = angles.with ? angles.with(move.axis, move.from + (move.to - move.from) * eased) : angles;
      tuner.vswr = move.before + (move.after - move.before) * eased;
      render();
      tuner.angles = angles;
      tuner.vswr = vswr;
    },
  });
  const busy = () => Boolean(shift || searching);
  function wake() { if (visible && busy()) loop.start(); else { loop.stop(); render(); } }

  /** The plasma has finished changing. */
  function settled() {
    points = [];
    remember();
    if (controller) return decide(true);
    say(tuner.vswr < ENTER ? `VSWR is ${value()}, still matched.`
      : `The plasma changed and the best match moved. VSWR is now ${value()}. ${tuner.vswr <= EXIT ? "The controller would leave this alone until 1.4." : "Find it again, or let the controller."}`);
    render();
    wake();
  }

  function change() {
    finishMove();
    const from = [...tuner.best];
    if (shift) tuner.best = [...shift.to];
    const to = tuner.bigChange();
    tuner.best = from;
    if (still.matches) { shift = null; tuner.best = to; tuner.measure(); settled(); return; }
    shift = { from, to, t: 0 };
    wake();
  }

  function reset() {
    tuner = createTuner();
    points = [];
    move = shift = null;
    searching = false;
    tally = { moves: 0, ms: 0 };
    setController(false);
    remember();
    say("Drag the dot into the blue area, where VSWR is under 1.2.");
    wake();
  }

  /** The visitor turns the capacitors: `turn` moves them, from a slider or the map. */
  function byHand(turn) {
    const tookOver = controller;
    if (controller) setController(false);
    const before = tuner.matched && tuner.vswr < ENTER;
    turn();
    if (tuner.vswr < ENTER) {
      if (!before) say(`Matched by hand. Now change the plasma, or let the controller take over.`, "ok");
    } else if (before || tookOver || status.dataset.tone === "ok") say("Your turn. Get VSWR under 1.2.");
    if (!shift) loop.stop();
    render();
  }
  sliders.forEach((slider, axis) => on(slider, "input", () => {
    const turned = toRad(slider.valueAsNumber);
    byHand(() => { tuner.turnTo(axis, turned); remember(); });
  }));

  // A mouse can press anywhere on the map. A finger has to start on the dot, so
  // the rest of the map still scrolls the page.
  let drag = null;
  function dragTo(event) {
    const box = svg.getBoundingClientRect();
    const angles = anglesAt(event.clientX - box.left - svg.clientLeft - drag.dx, event.clientY - box.top - svg.clientTop - drag.dy, size);
    byHand(() => {
      angles.forEach((angle, axis) => tuner.turnTo(axis, angle));
      points = []; // the trail is for the controller's search, not a scribble
      remember();
    });
  }
  const onDot = event => event.target.classList.contains("tune-grab");
  on(svg, "pointerdown", event => {
    if (drag || !size || event.button !== 0 || (event.pointerType === "touch" && !onDot(event))) return;
    const box = svg.getBoundingClientRect(), [x, y] = place(tuner.angles, size);
    // Picking up the dot off-center doesn't make it jump.
    drag = { id: event.pointerId, dx: 0, dy: 0 };
    if (onDot(event)) Object.assign(drag, { dx: event.clientX - box.left - svg.clientLeft - x, dy: event.clientY - box.top - svg.clientTop - y });
    svg.setPointerCapture(event.pointerId);
    svg.dataset.dragging = "";
    dragTo(event);
  });
  on(svg, "pointermove", event => { if (event.pointerId === drag?.id) dragTo(event); });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(svg, type, event => {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    delete svg.dataset.dragging;
  });
  on(auto, "click", () => {
    if (controller) {
      setController(false);
      say(tuner.vswr < ENTER ? "You have the capacitors. VSWR is under 1.2 now." : "You have the capacitors. Get VSWR under 1.2.");
      wake();
      return;
    }
    setController(true);
    if (shift) { wake(); return; }
    decide(false);
  });
  on($("[data-change]"), "click", change);
  on($("[data-reset]"), "click", reset);

  const resize = new ResizeObserver(() => {
    const next = Math.round(svg.clientWidth);
    if (next === size) return;
    size = next;
    structure();
  });
  reset();
  resize.observe(svg);

  return {
    pause() { visible = false; loop.stop(); },
    resume() { visible = true; if (busy()) loop.start(); },
    destroy() { loop.stop(); resize.disconnect(); listeners.abort(); },
  };
}
