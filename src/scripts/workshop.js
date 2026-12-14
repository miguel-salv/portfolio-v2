import { setupHornetSticker } from "./hornet-sticker.js";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const boardTurnFrames = Array.from({ length: 21 }, (_, frame) => ({
  transform: `scaleX(${Math.max(.22, Math.abs(Math.cos(Math.PI * frame / 20)))})`,
}));
const boardFadeFrames = [
  { opacity: 0, offset: 0 },
  { opacity: 0, offset: .43 },
  { opacity: 1, offset: .57 },
  { opacity: 1, offset: 1 },
];
let cleanup = () => {};

// Move a soft reflection across the baked metal mask only at the opening pose.
function setupMatcherLight(hero, signal) {
  const media = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 761px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)");
  const still = hero.querySelector(".workshop-scene");
  const journey = document.querySelector("[data-journey]");
  let surface, frame, x, y;

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    surface?.removeAttribute("data-reflection");
    surface = null;
  }

  function paint() {
    frame = 0;
    const next = hero.classList.contains("is-handoff-source")
      ? document.querySelector(".hero-matcher-handoff:not([hidden])") : still;
    if (next !== surface) clear();
    if (!next) return;
    const rect = next.getBoundingClientRect();
    const width = Math.min(rect.width, rect.height * 4 / 3);
    const dx = x - rect.left - rect.width / 2;
    const dy = y - rect.top - rect.height / 2;
    if (!width || Math.abs(dx) > width / 2 || Math.abs(dy) > width * .375) return clear();
    surface = next;
    // The gradient is 2.5 times the aperture width, so its offset runs backwards.
    const position = 50 - 100 * (dx + dy * .36) / (1.5 * rect.width);
    surface.style.setProperty("--reflection-x", position.toFixed(2) + "%");
    surface.setAttribute("data-reflection", "");
  }

  hero.addEventListener("pointermove", event => {
    if (!media.matches || event.pointerType === "touch" || window.scrollY ||
        hero.hasAttribute("data-power-on") || journey?.dataset.motionPaused === "true") return;
    x = event.clientX;
    y = event.clientY;
    if (!frame) frame = requestAnimationFrame(paint);
  }, { signal, passive: true });
  hero.addEventListener("pointerleave", clear, { signal });
  media.addEventListener("change", clear, { signal });
  window.addEventListener("scroll", clear, { signal, passive: true });
  window.addEventListener("blur", clear, { signal });
  signal.addEventListener("abort", clear);
}

function initWorkshop() {
  cleanup();
  const hero = document.querySelector("[data-workshop-hero]");
  if (!hero) return;
  const controller = new AbortController();
  const { signal } = controller;
  let chaseTimer = 0;
  setupMatcherLight(hero, signal);

  // Astro can reinitialize the same page after an anchor jump or cancelled swap.
  if (!hero.dataset.greeting) {
    try {
      hero.dataset.greeting = sessionStorage.getItem("portfolio-home-seen") ? "returning" : "first";
      sessionStorage.setItem("portfolio-home-seen", "1");
    } catch {
      hero.dataset.greeting = "first";
    }
  }
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) hero.dataset.greeting = "returning";
  }, { signal });

  const keychain = document.querySelector(".project-card--keychain");
  const flipButton = document.querySelector("[data-workshop-flip]");
  const boardSwitch = document.querySelector("[data-workshop-switch]");
  const board = keychain?.querySelector(".keychain-board");
  const boardFront = keychain?.querySelector(".keychain-board-front");
  const boardBack = keychain?.querySelector(".keychain-board-back");
  const status = document.querySelector("[data-workshop-play-status]");
  let boardTurn;
  setupHornetSticker(document.querySelector(".portrait-hornet"), { reduced, signal });
  const stopChase = () => {
    window.clearTimeout(chaseTimer);
    keychain?.classList.remove("is-chasing");
  };
  const finishBoardTurn = () => {
    boardTurn?.forEach(animation => animation.cancel());
    boardTurn = null;
    keychain?.classList.remove("is-turning");
  };
  const showBoardBack = (show) => {
    if (keychain && keychain.classList.contains("is-flipped") !== show && !reduced.matches && board?.animate && boardBack?.animate) {
      if (boardTurn) {
        boardTurn.forEach(animation => animation.reverse());
      } else {
        const timing = { duration: 480, easing: "cubic-bezier(.45, 0, .55, 1)", fill: "both",
          direction: show ? "normal" : "reverse" };
        // Transform and opacity can run on the compositor during page work.
        const turn = [board.animate(boardTurnFrames, timing), boardBack.animate(boardFadeFrames, timing)];
        boardTurn = turn;
        keychain.classList.add("is-turning");
        turn[0].onfinish = () => {
          if (boardTurn === turn && turn[0].playState === "finished") finishBoardTurn();
        };
      }
    }
    keychain?.classList.toggle("is-flipped", show);
    flipButton?.setAttribute("aria-pressed", String(show));
    boardFront?.setAttribute("aria-hidden", String(show));
    boardBack?.setAttribute("aria-hidden", String(!show));
  };
  if (keychain && flipButton) {
    flipButton.hidden = false;
    flipButton.addEventListener("click", () => {
      const show = !keychain.classList.contains("is-flipped");
      stopChase();
      showBoardBack(show);
      if (status) status.textContent = show ? "Showing the back of the Kirby circuit board." : "Showing the front of the Kirby circuit board.";
    }, { signal });
  }
  boardSwitch?.addEventListener("click", () => {
    if (!keychain?.classList.contains("is-flipped")) return;
    if (document.activeElement === boardSwitch) flipButton?.focus({ preventScroll: true });
    showBoardBack(false);
    keychain.classList.add("is-chasing");
    if (status) status.textContent = reduced.matches ? "Showing the illuminated LED photo." : "The five LED photos show the chase. It switches off after nine loops.";
    if (!reduced.matches) chaseTimer = window.setTimeout(() => {
      stopChase();
      if (status) status.textContent = "The LED chase has switched off.";
    }, 4500);
  }, { signal });

  const preferencesChanged = () => {
    document.documentElement.toggleAttribute("data-workshop-hidden", document.hidden);
    if (document.hidden || reduced.matches) {
      stopChase();
      finishBoardTurn();
    }
  };
  document.addEventListener("visibilitychange", preferencesChanged, { signal });
  reduced.addEventListener("change", preferencesChanged, { signal });
  preferencesChanged();
  document.documentElement.classList.add("workshop-ready");
  document.addEventListener("astro:after-swap", () => {
    if (!hero.isConnected) cleanup();
  }, { signal });
  cleanup = () => {
    cleanup = () => {};
    document.documentElement.classList.remove("workshop-ready");
    document.documentElement.removeAttribute("data-workshop-hidden");
    controller.abort();
    finishBoardTurn();
    window.clearTimeout(chaseTimer);
  };
}

document.addEventListener("astro:page-load", initWorkshop);
