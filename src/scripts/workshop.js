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

function setupHomepageDetails(hero, signal) {
  const greeting = hero.querySelector("[data-matcher-greeting]");
  const robot = document.querySelector("[data-header-robot]");
  const desktop = matchMedia("(min-width: 1101px) and (forced-colors: none)");
  const scrolling = document.scrollingElement;
  const journey = document.querySelector("[data-continuous-journey]");
  const track = journey?.querySelector("[data-journey-track]");
  const stage = track?.querySelector(".project-journey-stage");
  const robotFigure = journey?.querySelector("#project-robot .project-journey-still");
  const pickupProgress = .68;
  const trackClearance = 88;
  const wheelRadius = 8;
  let frame = 0;
  let displayedProgress;
  let previousFrame;
  let robotFrame = 0;
  let holdingBottle = false;
  let bottleWasHeld = false;
  let bottleProgress;
  let bottleOffset = 0;
  let route;

  greeting.hidden = false;
  greeting.addEventListener("click", () => {
    const smiling = greeting.getAttribute("aria-pressed") === "true";
    greeting.setAttribute("aria-pressed", String(!smiling));
  }, { signal });

  document.addEventListener("portfolio:robot-frame", ({ detail: { frame: displayedFrame } }) => {
    if (!desktop.matches || reduced.matches) return;
    robotFrame = displayedFrame;
    // render_story_world.py seats the robot at frame 48 and closes its gripper at 62.
    holdingBottle = robotFrame >= 62;
    queuePaint();
  }, { signal });

  function measureRoute(scrollY) {
    const distance = scrolling.scrollHeight - scrolling.clientHeight;
    const travelWidth = Math.max(0, robot.getBoundingClientRect().width - trackClearance);
    const viewport = window.innerHeight;
    if (!stage || !robotFigure) return { distance, travelWidth, viewport, start: distance, end: distance };
    let start, end;
    if (journey.classList.contains("is-static")) {
      const figure = robotFigure.getBoundingClientRect();
      start = scrollY + figure.top - viewport * .75;
      end = start + Math.min(figure.height, viewport * .7) + viewport * .15;
    } else {
      const pin = parseFloat(getComputedStyle(stage).top) || 0;
      const travel = Math.max(1, track.offsetHeight - stage.offsetHeight);
      end = scrollY + track.getBoundingClientRect().bottom - stage.offsetHeight - pin;
      start = end - travel / 3;
    }
    return { start, end, viewport, distance, travelWidth };
  }

  function routeTarget(scrollY) {
    const { start, end, viewport, distance } = route;
    if (reduced.matches || distance <= 0) return 0;
    // An anchor jump can bypass the reverse frames entirely.
    if (scrollY < start - viewport * .25) {
      holdingBottle = false;
      robotFrame = 0;
    }
    const approach = Math.max(1, start + .65 * (end - start));
    if (!holdingBottle) {
      const arrived = robotFrame >= 48 && scrollY >= start;
      return pickupProgress * (arrived ? 1 : Math.max(0, Math.min(1, scrollY / approach)));
    }
    const exitProgress = Math.max(0, Math.min(1, (scrollY - end) / Math.max(1, distance - end - 2)));
    return pickupProgress + (1 - pickupProgress) * exitProgress;
  }

  function paint(now) {
    frame = 0;
    hero.toggleAttribute("data-greeting-available", window.scrollY <= 3);
    if (!robot || !scrolling) return;
    robot.hidden = !desktop.matches;
    if (robot.hidden || document.hidden) {
      displayedProgress = undefined;
      bottleProgress = undefined;
      bottleOffset = 0;
      previousFrame = undefined;
      return;
    }
    route ??= measureRoute(window.scrollY);
    const target = routeTarget(window.scrollY);
    const elapsed = Math.min(now - (previousFrame ?? now - 16), 32);
    // A slow frame in the 3D decoder should not make the header jump farther.
    const frameLimit = 9 / Math.max(1, route.travelWidth);
    const remaining = target - (displayedProgress ?? target);
    if (reduced.matches || Math.abs(remaining) < .0005) {
      displayedProgress = target;
    } else {
      // Chapter pacing and anchor jumps can move the scroll position in large steps.
      const step = Math.min(Math.abs(remaining) * (1 - Math.exp(-elapsed / 68)), elapsed / 500, frameLimit);
      displayedProgress += Math.sign(remaining) * step;
      queuePaint();
    }
    const collected = holdingBottle && !reduced.matches;
    const bottleTarget = collected ? displayedProgress : pickupProgress;
    if (collected !== bottleWasHeld) {
      // Preserve the bottle’s screen position when the gripper changes state mid-scroll.
      bottleOffset = (bottleProgress ?? bottleTarget) - bottleTarget;
      bottleWasHeld = collected;
    }
    const bottleStep = Math.min(Math.abs(bottleOffset) * (1 - Math.exp(-elapsed / 55)), frameLimit);
    bottleOffset -= Math.sign(bottleOffset) * bottleStep;
    if (Math.abs(bottleOffset) > .0005) queuePaint();
    else bottleOffset = 0;
    bottleProgress = bottleTarget + bottleOffset;
    previousFrame = frame ? now : undefined;
    // Match the artwork’s tire radius. Distance determines the angle in either direction.
    const position = displayedProgress * route.travelWidth;
    const wheelAngle = position / wheelRadius;
    robot.style.setProperty("--robot-x", `${position.toFixed(2)}px`);
    robot.style.setProperty("--bottle-x", `${(bottleProgress * route.travelWidth).toFixed(2)}px`);
    robot.style.setProperty("--robot-wheel-angle", `${wheelAngle.toFixed(3)}rad`);
    robot.toggleAttribute("data-collected", collected);
  }
  function queuePaint() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  window.addEventListener("scroll", queuePaint, { signal, passive: true });
  function invalidateRoute() {
    route = undefined;
    queuePaint();
  }
  window.addEventListener("resize", invalidateRoute, { signal });
  window.addEventListener("pageshow", invalidateRoute, { signal });
  document.addEventListener("visibilitychange", invalidateRoute, { signal });
  desktop.addEventListener("change", invalidateRoute, { signal });
  reduced.addEventListener("change", invalidateRoute, { signal });
  const observer = new ResizeObserver(invalidateRoute);
  observer.observe(document.body);
  if (track) observer.observe(track);
  if (robot) observer.observe(robot);
  signal.addEventListener("abort", () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    if (robot) robot.hidden = true;
  });
  paint(performance.now());
}

function initWorkshop() {
  cleanup();
  const hero = document.querySelector("[data-workshop-hero]");
  if (!hero) return;
  const controller = new AbortController();
  const { signal } = controller;
  let chaseTimer = 0;
  setupMatcherLight(hero, signal);
  setupHomepageDetails(hero, signal);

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
