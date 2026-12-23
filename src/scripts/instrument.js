import {
  createState,
  MODE_AUTO,
  MODE_MANUAL,
  MOTOR_MIN_POS,
  MOTOR_MAX_POS,
} from "./demos/impedance-matcher/state.js";
import {
  matchingTick,
  setMotorStep,
  vswrSurface,
  SWEET_M1_DEG,
  SWEET_M2_DEG,
} from "./demos/impedance-matcher/matcher.js";
import { createLoop } from "./demos/platform.js";
import { createField3D } from "./demos/impedance-matcher/field3d.js";
let cleanupInstrument = () => {};
document.addEventListener('astro:before-preparation', () => cleanupInstrument());

export function mountInstrument() {
  const root = document.querySelector("[data-instrument]");
  const toggle = document.querySelector("[data-instrument-toggle]");
  if (!root || root.dataset.instrumentMounted === "true") return;
  root.dataset.instrumentMounted = "true";
  if (toggle) {
    cleanupInstrument = wireDisclosure(root, toggle);
  } else {
    // No disclosure trigger: mount immediately
    const controller = init(root);
    cleanupInstrument = () => { controller?.dispose(); delete root.dataset.instrumentMounted; };
  }
}

// Collapse the tuner behind a disclosure; init runs lazily on first expand
// and returns a controller so re-collapsing can halt the auto-tune loop
function wireDisclosure(root, toggle) {
  const abort = new AbortController();
  const { signal } = abort;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const label = toggle.querySelector(".instrument-toggle-text");
  const heading = root.querySelector("#instrument-title") || document.getElementById("instrument-heading");
  if (heading) heading.setAttribute("tabindex", "-1");

  let controller = null;
  let expanded = toggle.getAttribute("aria-expanded") === "true";
  let closeTimer = 0;
  let closeHandler = null;

  toggle.hidden = false;

  const cancelDisclosureMotion = () => {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
    if (closeHandler) root.removeEventListener("animationend", closeHandler);
    closeHandler = null;
    root.classList.remove("is-entering", "is-leaving");
  };

  const finishCollapse = () => {
    cancelDisclosureMotion();
    if (expanded) return;
    root.hidden = true;
    if (root.contains(document.activeElement)) {
      const modeControl = root.closest('[data-matcher-exhibit]')?.querySelector('[data-matcher-mode][aria-pressed="true"]');
      (modeControl || toggle).focus({ preventScroll: true });
    }
  };

  const journey = root.closest("[data-journey]");
  const syncTuning = () => journey?.classList.toggle("is-tuning", expanded);

  toggle.addEventListener("click", () => {
    expanded = !expanded;
    cancelDisclosureMotion();
    toggle.setAttribute("aria-expanded", String(expanded));
    syncTuning();

    if (expanded) {
      root.hidden = false;
      if (!controller) controller = init(root);
      controller?.enable3D?.();
      controller?.resume?.();
      if (label) label.textContent = "Hide the tuner";
      if (!motionQuery.matches && !root.closest('[data-matcher-exhibit]')) {
        root.classList.add("is-entering");
        root.addEventListener(
          "animationend",
          () => root.classList.remove("is-entering"),
          { once: true }
        );
      }
      if (heading && !root.closest('[data-matcher-exhibit]')) heading.focus({ preventScroll: true });
    } else {
      controller?.pause();
      if (label) label.textContent = "Open the matched bench";
      if (motionQuery.matches || root.closest('[data-matcher-exhibit]')) {
        finishCollapse();
      } else {
        root.classList.add("is-leaving");
        closeHandler = finishCollapse;
        root.addEventListener("animationend", closeHandler, { once: true });
        closeTimer = window.setTimeout(finishCollapse, 280);
      }
    }
  }, { signal });

  motionQuery.addEventListener?.("change", (event) => {
    if (!event.matches) return;
    cancelDisclosureMotion();
    if (!expanded) finishCollapse();
  }, { signal });
  // Cancelled navigation remounts this same disclosure. Restore its displayed
  // open state and renderer instead of leaving a dead, expanded tuner behind.
  if (expanded) {
    if (label) label.textContent = "Hide the tuner";
    controller = init(root);
    controller?.enable3D?.();
    controller?.resume?.();
    syncTuning();
  }
  return () => { abort.abort(); cancelDisclosureMotion(); controller?.dispose(); delete root.dataset.instrumentMounted; };
}

function init(root) {
  const abort = new AbortController();
  const { signal } = abort;
  let disposed = false;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reduceMotion = () => motionQuery.matches;

  const fieldWrap = root.querySelector("[data-field]");
  const c1Input = root.querySelector("[data-c1]");
  const c2Input = root.querySelector("[data-c2]");
  const c1Read = root.querySelector("[data-c1-read]");
  const c2Read = root.querySelector("[data-c2-read]");
  const autoBtn = root.querySelector("[data-autotune]");
  const detuneBtn = root.querySelector("[data-detune]");
  const vswrEl = root.querySelector("[data-vswr]");
  const rlEl = root.querySelector("[data-return-loss]");
  const refEl = root.querySelector("[data-ref]");
  const statusEl = root.querySelector("[data-status]");
  const liveEl = root.querySelector("[data-live]");
  if (!fieldWrap || !c1Input || !c2Input || !autoBtn) return;

  const state = createState();
  state.radioTX = true;

  // Worst-case VSWR across the travel envelope; anchors the colour ramp
  const V_MAX = Math.max(
    vswrSurface(MOTOR_MIN_POS, MOTOR_MIN_POS),
    vswrSurface(MOTOR_MIN_POS, MOTOR_MAX_POS),
    vswrSurface(MOTOR_MAX_POS, MOTOR_MIN_POS),
    vswrSurface(MOTOR_MAX_POS, MOTOR_MAX_POS)
  );

  const LOGICAL = 240; // 2D field logical size (DPR-scaled backing store)
  const trail = []; // Recent {m1, m2} degrees during auto-tune

  const clampDeg = (v) => Math.max(MOTOR_MIN_POS, Math.min(MOTOR_MAX_POS, v));
  // Continuous (unrounded) motor angle in degrees
  const m1deg = () => (state.motor1_pos * 180) / Math.PI;
  const m2deg = () => (state.motor2_pos * 180) / Math.PI;

  function hexToRgb(hex) {
    const h = hex.trim().replace("#", "");
    const n = h.length === 3
      ? h.split("").map((c) => c + c).join("")
      : h.padEnd(6, "0").slice(0, 6);
    return [
      parseInt(n.slice(0, 2), 16),
      parseInt(n.slice(2, 4), 16),
      parseInt(n.slice(4, 6), 16),
    ];
  }

  const mix = (a, b, t) => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
  const rgb = (c, alpha) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha ?? 1})`;

  // Reads direct-hex tokens only; re-read on theme change
  function palette() {
    const cs = getComputedStyle(document.documentElement);
    const tok = (name, fallback) => {
      const raw = cs.getPropertyValue(name).trim();
      return hexToRgb(raw && raw.startsWith("#") ? raw : fallback);
    };
    const good = tok("--brand-light", "#4d789d");
    const stone = tok("--stone", "#aaa28f");
    const bone = tok("--bone", "#E8E6E1");
    return {
      good,
      bad: mix(stone, bone, 0.42),
      accent: tok("--brand", "#3d5a73"),
      ink: tok("--ink", "#292822"),
      bone,
      paper: tok("--paper", "#E8E6E1"),
    };
  }

  // ---------------------------------------------------------------------------
  // Renderers. A 2D heatmap ships by default; when WebGL is available we lazily
  // upgrade to a 3D relief of the same surface. Both expose the same interface
  // ({el, render, refreshPalette, pointerToDeg, ballAt, nearestDeg, resize, dispose}), and render()
  // takes a scene snapshot {m1, m2, trail, matchGlow} in degrees.
  // ---------------------------------------------------------------------------
  function create2DRenderer(mount) {
    const canvas = document.createElement("canvas");
    canvas.className = "instrument-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL * dpr;
    canvas.height = LOGICAL * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    ctx.scale(dpr, dpr);
    canvas.style.touchAction = "none";
    mount.appendChild(canvas);

    let pal = palette();
    let field = null; // Cached VSWR bitmap (rebuilt on theme change)
    const xOf = (m1) => (m1 / MOTOR_MAX_POS) * LOGICAL;
    const yOf = (m2) => (1 - m2 / MOTOR_MAX_POS) * LOGICAL;

    function buildField() {
      pal = palette();
      const off = document.createElement("canvas");
      off.width = canvas.width;
      off.height = canvas.height;
      const octx = off.getContext("2d");
      if (!octx) throw new Error("2D canvas unavailable");
      octx.scale(dpr, dpr);
      const CELLS = 60;
      const cell = LOGICAL / CELLS;
      for (let i = 0; i < CELLS; i++) {
        const m1 = ((i + 0.5) / CELLS) * MOTOR_MAX_POS;
        for (let j = 0; j < CELLS; j++) {
          const m2 = (1 - (j + 0.5) / CELLS) * MOTOR_MAX_POS;
          const height = (vswrSurface(m1, m2) - 1) / (V_MAX - 1);
          octx.fillStyle = rgb(pal.good, 0.29 * (1 - Math.sqrt(height)));
          octx.fillRect(i * cell, j * cell, cell, cell);
        }
      }

      const divisions = 8; // Same capacitor grid as the 3D floor
      octx.strokeStyle = rgb(pal.ink, 0.22);
      octx.lineWidth = 0.6;
      octx.beginPath();
      for (let i = 1; i < divisions; i++) {
        const position = (LOGICAL * i) / divisions;
        octx.moveTo(position, 0);
        octx.lineTo(position, LOGICAL);
        octx.moveTo(0, position);
        octx.lineTo(LOGICAL, position);
      }
      octx.stroke();

      // Let the fill and grid lines taper into the page at the plot edges.
      octx.globalCompositeOperation = "destination-in";
      for (const [x, y] of [[LOGICAL, 0], [0, LOGICAL]]) {
        const fade = octx.createLinearGradient(0, 0, x, y);
        fade.addColorStop(0, "transparent");
        fade.addColorStop(0.12, "black");
        fade.addColorStop(0.88, "black");
        fade.addColorStop(1, "transparent");
        octx.fillStyle = fade;
        octx.fillRect(0, 0, LOGICAL, LOGICAL);
      }
      field = off;
    }

    function render({ m1, m2, trail, matchGlow }) {
      if (!field) buildField();
      ctx.clearRect(0, 0, LOGICAL, LOGICAL);
      ctx.drawImage(field, 0, 0, LOGICAL, LOGICAL);

      if (trail.length > 1) {
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = rgb(pal.ink, 0.95);
        ctx.beginPath();
        ctx.moveTo(xOf(trail[0].m1), yOf(trail[0].m2));
        for (let i = 1; i < trail.length; i++) ctx.lineTo(xOf(trail[i].m1), yOf(trail[i].m2));
        ctx.stroke();
      }

      const tx = xOf(SWEET_M1_DEG);
      const ty = yOf(SWEET_M2_DEG);
      ctx.beginPath();
      ctx.arc(tx, ty, 8, 0, Math.PI * 2);
      ctx.moveTo(tx - 13, ty);
      ctx.lineTo(tx - 5, ty);
      ctx.moveTo(tx + 5, ty);
      ctx.lineTo(tx + 13, ty);
      ctx.moveTo(tx, ty - 13);
      ctx.lineTo(tx, ty - 5);
      ctx.moveTo(tx, ty + 5);
      ctx.lineTo(tx, ty + 13);
      ctx.strokeStyle = rgb(pal.paper, 0.95);
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = rgb(pal.ink);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cx = xOf(m1);
      const cy = yOf(m2);
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fillStyle = rgb(mix(pal.ink, pal.good, matchGlow));
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgb(pal.paper, 0.95);
      ctx.stroke();
    }

    return {
      el: canvas,
      render,
      refreshPalette() {
        field = null;
      },
      pointerToDeg(event) {
        const r = canvas.getBoundingClientRect();
        const px = (event.clientX - r.left) / r.width;
        const py = (event.clientY - r.top) / r.height;
        return [
          clampDeg(Math.round(px * MOTOR_MAX_POS)),
          clampDeg(Math.round((1 - py) * MOTOR_MAX_POS)),
        ];
      },
      ballAt(m1, m2) {
        const r = canvas.getBoundingClientRect();
        return [r.left + (m1 / MOTOR_MAX_POS) * r.width, r.top + (1 - m2 / MOTOR_MAX_POS) * r.height];
      },
      nearestDeg(clientX, clientY) {
        return this.pointerToDeg({ clientX, clientY });
      },
      resize() {},
      dispose() {
        canvas.remove();
      },
    };
  }

  let renderer = create2DRenderer(fieldWrap);
  let renderer3D = false;
  let upgrading3D = false;

  let matchGlow = 0; // Dot colour: 0 = ink, 1 = matched blue
  let glowRaf = 0;

  function stepGlow() {
    const target = currentVSWR() < 1.05 ? 1 : 0;
    if (reduceMotion()) {
      matchGlow = target;
      return;
    }
    matchGlow += (target - matchGlow) * 0.12;
    if (Math.abs(target - matchGlow) < 0.004) matchGlow = target;
  }

  // Keep ticking the glow fade on rAF when nothing else drives frames
  function ensureGlowSettles() {
    if (reduceMotion() || glowRaf || loop.running) return;
    const target = currentVSWR() < 1.05 ? 1 : 0;
    if (matchGlow === target) return;
    glowRaf = requestAnimationFrame(() => {
      glowRaf = 0;
      draw();
      ensureGlowSettles();
    });
  }

  const buildScene = () => ({ m1: m1deg(), m2: m2deg(), trail, matchGlow });

  function draw() {
    stepGlow();
    renderer.render(buildScene());
  }

  // WebGL capability probe; skips the 3D upgrade on unsupported contexts
  function hasWebGL() {
    try {
      const c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (_) {
      return false;
    }
  }

  // Swap the 2D field for the 3D relief once three.js loads. Runs after boot;
  // any failure keeps the 2D renderer available as a fallback.
  async function tryUpgrade3D() {
    if (root.dataset.flatField === 'true' || disposed) return;
    if (renderer3D || upgrading3D || !hasWebGL()) return;
    upgrading3D = true;
    let THREE;
    try {
      THREE = await import("../vendor/three-0.170.0.module.min.js");
    } catch (error) {
      console.warn("Unable to load the 3D tuner renderer.", error);
      upgrading3D = false;
      return;
    }
    if (disposed) return;
    let next;
    try {
      next = createField3D(THREE, {
        mount: fieldWrap,
        vswrSurface,
        vMax: V_MAX,
        motorMax: MOTOR_MAX_POS,
        sweetM1: SWEET_M1_DEG,
        sweetM2: SWEET_M2_DEG,
        palette,
      });
    } catch (error) {
      console.warn("Unable to initialize the 3D tuner renderer.", error);
      upgrading3D = false;
      return;
    }
    const prev = renderer;
    renderer = next;
    renderer3D = true;
    upgrading3D = false;
    bindPointer(renderer.el);
    prev.dispose();
    draw();
  }

  const currentVSWR = () => vswrSurface(m1deg(), m2deg());
  const fmtVSWR = (v) => v.toFixed(2);
  function setStatus(v) {
    let label = "Reflecting";
    let mod = "is-off";
    if (v < 1.05) {
      label = "Matched";
      mod = "is-matched";
    } else if (v < 1.5) {
      label = "Near match";
      mod = "is-near";
    }
    statusEl.textContent = label;
    statusEl.className = `instrument-status ${mod}`;
  }

  // ~1.2 VSWR at ~95 W forward: forward power is fixed, reflected derives from
  // the live reflection coefficient
  const P_FWD = 95; // W

  function updateReadout() {
    const v = currentVSWR();
    const gamma = (v - 1) / (v + 1);
    const reflFrac = gamma * gamma; // Fraction of forward power reflected
    const refW = reflFrac * P_FWD; // Reflected power, watts
    const returnLoss = gamma < 1e-4 ? Infinity : -20 * Math.log10(gamma);
    const m1 = Math.round(m1deg());
    const m2 = Math.round(m2deg());

    if (vswrEl) vswrEl.textContent = fmtVSWR(v);
    if (rlEl) rlEl.textContent = returnLoss >= 40 ? "> 40 dB" : `${returnLoss.toFixed(1)} dB`;
    if (refEl) refEl.textContent = refW < 10 ? `${refW.toFixed(1)}\u00A0W` : `${Math.round(refW)}\u00A0W`;
    if (c1Read) c1Read.textContent = `${m1}\u00B0`;
    if (c2Read) c2Read.textContent = `${m2}\u00B0`;
    setStatus(v);

    const vt = `${v.toFixed(2)} to 1`;
    c1Input.setAttribute("aria-valuetext", `${m1} degrees, VSWR ${vt}`);
    c2Input.setAttribute("aria-valuetext", `${m2} degrees, VSWR ${vt}`);
    document.dispatchEvent(new CustomEvent('portfolio:matcher-state', { detail: { m1: m1deg(), m2: m2deg(), vswr: v } }));
  }

  const announce = (msg) => {
    if (liveEl) liveEl.textContent = msg;
  };

  const refresh = () => {
    updateReadout();
    draw();
    ensureGlowSettles();
  };

  function syncInputs() {
    c1Input.value = String(state.motor1Pos);
    c2Input.value = String(state.motor2Pos);
  }

  function setPositions(c1, c2) {
    setMotorStep(state, 1, clampDeg(c1));
    setMotorStep(state, 2, clampDeg(c2));
  }

  function onSlider() {
    stopAuto(false);
    trail.length = 0;
    setPositions(Number(c1Input.value), Number(c2Input.value));
    refresh();
  }
  // Taking hold of a slider stops the tuning loop, which would move it away.
  for (const input of [c1Input, c2Input]) input.addEventListener("pointerdown", () => { if (loop.running) stopAuto(false); }, { signal });
  c1Input.addEventListener("input", onSlider, { signal });
  c2Input.addEventListener("input", onSlider, { signal });
  c1Input.addEventListener("change", () => announce(`Capacitor 1 ${state.motor1Pos} degrees. VSWR ${currentVSWR().toFixed(2)} to 1.`), { signal });
  c2Input.addEventListener("change", () => announce(`Capacitor 2 ${state.motor2Pos} degrees. VSWR ${currentVSWR().toFixed(2)} to 1.`), { signal });

  // Draggable field (pointer enhancement; sliders remain the a11y path).
  // The ball can be taken from anywhere close to it and follows the pointer from
  // there; pressing elsewhere on the sheet brings it over. Position lookups live
  // on the active renderer and rebind on 3D upgrade.
  const phoneInput = window.matchMedia('(max-width: 760px)');
  const pageSwipe = () => Boolean(root.closest('[data-matcher-exhibit]')) && phoneInput.matches;
  let dragging = false;
  let grip = [0, 0]; // Pointer minus ball, kept for the whole drag
  let pointerRaf = 0;
  let pendingPointer = null;

  function gripOn(x, y, touch) {
    const [bx, by] = renderer.ballAt(m1deg(), m2deg());
    return Math.hypot(x - bx, y - by) <= (touch ? 34 : 24) ? [x - bx, y - by] : null;
  }
  function moveBall([x, y], from = [m1deg(), m2deg()]) {
    const deg = renderer.nearestDeg(x - grip[0], y - grip[1], from);
    setPositions(deg[0], deg[1]);
    syncInputs();
    refresh();
  }
  function onPointerDown(event) {
    if (event.button || dragging) return;
    const point = [event.clientX, event.clientY];
    const touch = event.pointerType === "touch";
    const held = gripOn(...point, touch);
    // The embedded phone plot scrolls the page, except from the ball itself.
    if (!held && touch && pageSwipe()) return;
    const deg = held ? null : renderer.pointerToDeg(event);
    if (!held && !deg) return;
    if (!touch) event.preventDefault(); // No text selection while dragging
    dragging = true;
    grip = held || [0, 0];
    renderer.el.style.cursor = "grabbing";
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (_) { /* Capture optional */ }
    stopAuto(false);
    trail.length = 0;
    if (held) refresh();
    else moveBall(point, deg);
  }
  function onPointerMove(event) {
    if (!dragging) {
      if (event.pointerType !== "touch") renderer.el.style.cursor = gripOn(event.clientX, event.clientY) ? "grab" : "";
      return;
    }
    pendingPointer = [event.clientX, event.clientY];
    if (pointerRaf) return;
    pointerRaf = requestAnimationFrame(() => {
      pointerRaf = 0;
      moveBall(pendingPointer);
      pendingPointer = null;
    });
  }
  function onPointerEnd(event) {
    if (!dragging) return;
    dragging = false;
    cancelAnimationFrame(pointerRaf);
    pointerRaf = 0;
    // A quick flick ends before its last move is drawn.
    if (pendingPointer) moveBall(pendingPointer);
    pendingPointer = null;
    renderer.el.style.cursor = "";
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch (_) { /* Ignore */ }
    announce(`VSWR ${currentVSWR().toFixed(2)} to 1.`);
  }
  function bindPointer(el) {
    const syncTouch = () => { el.style.touchAction = pageSwipe() ? 'pan-y pinch-zoom' : 'none'; };
    syncTouch();
    phoneInput.addEventListener('change', syncTouch, { signal });
    el.addEventListener("pointerdown", onPointerDown, { signal });
    el.addEventListener("pointermove", onPointerMove, { signal });
    el.addEventListener("pointerup", onPointerEnd, { signal });
    el.addEventListener("pointercancel", onPointerEnd, { signal });
    // Taking the ball by touch keeps the page still; any other touch scrolls it.
    el.addEventListener("touchstart", (event) => {
      const [touch] = event.changedTouches;
      if (event.touches.length === 1 && gripOn(touch.clientX, touch.clientY, true)) event.preventDefault();
    }, { signal, passive: false });
  }
  bindPointer(renderer.el);

  // Auto-tune: same matchingTick firmware on a fixed 50 Hz step; stops when the
  // firmware flags a match (state.atMatch)
  const MAX_TRAIL = 260;
  const SAFETY_TICKS = 4000; // Reduced-motion fast-forward ceiling
  let converged = false;
  let pausedRunning = false; // Was mid-tune when scrolled off-screen

  function setAutoUI(on) {
    autoBtn.setAttribute("aria-pressed", String(on));
    autoBtn.textContent = on ? "Tuning\u2026" : "Auto-tune";
    autoBtn.classList.toggle("is-tuning", on);
  }

  // One sim step; append to the path only once it has moved a perceptible bit
  function autoStep() {
    matchingTick(state);
    const m1 = m1deg();
    const m2 = m2deg();
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(m1 - last.m1, m2 - last.m2) > 0.15) {
      trail.push({ m1, m2 });
      if (trail.length > MAX_TRAIL) trail.shift();
    }
    if (state.atMatch) converged = true;
  }

  function seedTrail() {
    trail.length = 0;
    trail.push({ m1: m1deg(), m2: m2deg() });
  }

  const loop = createLoop(
    () => {
      if (converged) return;
      autoStep();
      syncInputs();
      refresh();
      if (converged) stopAuto(true);
    },
    { fixedStep: 1000 / 50 }
  );

  function startAuto() {
    if (loop.running) {
      stopAuto(false);
      return;
    }
    if (currentVSWR() < 1.03) {
      announce("Already matched.");
      return;
    }
    // Hand control to the descent firmware, seeded at the current position
    state.opMode = MODE_AUTO;
    state.atMatch = false;
    state.dM1 = 0.1;
    state.dM2 = 0.1;
    converged = false;
    seedTrail();

    if (reduceMotion()) {
      // Run the descent to completion, then show it statically
      for (let i = 0; i < SAFETY_TICKS && !converged; i++) autoStep();
      state.opMode = MODE_MANUAL;
      syncInputs();
      refresh();
      announce(`Matched. VSWR ${currentVSWR().toFixed(2)} to 1.`);
      return;
    }

    setAutoUI(true);
    announce("Auto-tuning\u2026");
    loop.start();
  }

  function stopAuto(done) {
    loop.stop();
    pausedRunning = false;
    state.opMode = MODE_MANUAL;
    setAutoUI(false);
    ensureGlowSettles();
    if (done) announce(`Matched. VSWR ${currentVSWR().toFixed(2)} to 1.`);
  }

  autoBtn.addEventListener("click", startAuto, { signal });

  detuneBtn?.addEventListener("click", () => {
    stopAuto(false);
    trail.length = 0;
    const rnd = (lo, hi) => Math.round(lo + Math.random() * (hi - lo));
    let m1;
    let m2;
    do {
      m1 = rnd(0, MOTOR_MAX_POS);
      m2 = rnd(0, MOTOR_MAX_POS);
    } while (Math.abs(m1 - SWEET_M1_DEG) < 35 && Math.abs(m2 - SWEET_M2_DEG) < 35);
    setPositions(m1, m2);
    syncInputs();
    refresh();
    announce(`Detuned. VSWR ${currentVSWR().toFixed(2)} to 1.`);
  }, { signal });

  motionQuery.addEventListener?.("change", (event) => {
    if (!event.matches) return;
    cancelAnimationFrame(glowRaf);
    glowRaf = 0;
    if (loop.running) {
      loop.stop();
      for (let i = 0; i < SAFETY_TICKS && !converged; i++) autoStep();
      state.opMode = MODE_MANUAL;
      setAutoUI(false);
      syncInputs();
    }
    refresh();
  }, { signal });

  // Re-render field on theme switch
  const themeObserver = new MutationObserver(() => {
    renderer.refreshPalette();
    draw();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // Pause the tune loop when scrolled off-screen
  let visibilityObserver;
  if ("IntersectionObserver" in window) {
    visibilityObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (pausedRunning && !loop.running) {
              pausedRunning = false;
              loop.start();
            }
          } else if (loop.running) {
            pausedRunning = true;
            loop.stop();
          }
        }
      },
      { rootMargin: "120px 0px" }
    );
    visibilityObserver.observe(root);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pausedRunning = loop.running; loop.stop(); }
    else if (pausedRunning && !root.hidden) { pausedRunning = false; loop.start(); }
  }, { signal });

  setPositions(SWEET_M1_DEG, SWEET_M2_DEG);
  syncInputs();
  refresh();

  return {
    dispose() {
      disposed = true; abort.abort(); loop.stop(); cancelAnimationFrame(glowRaf); cancelAnimationFrame(pointerRaf);
      themeObserver.disconnect(); visibilityObserver?.disconnect(); renderer.dispose();
    },
    enable3D() {
      tryUpgrade3D();
    },
    pause() {
      stopAuto(false);
      renderer.setPaused?.(true);
    },
    resume() {
      renderer.setPaused?.(false);
      draw();
    },
  };
}
