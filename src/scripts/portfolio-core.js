import { installProjectMotion } from "./project-motion.js";
import { navigate } from "astro:transitions/client";
import { installNavigationGuard } from "./navigation-guard.js";
import { installHeaderSelection } from "./header-selection.js";
import { createSectionNavigation, installSectionDestinationCover } from "./section-navigation.js";
import { filterCommands } from "./command-search.js";

let navToggle = document.querySelector(".mobile-toggle");
let navLinks = document.querySelector("#nav-links");
let themeToggle = document.querySelector("[data-theme-toggle]");
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const prefersReducedMotion = () => motionQuery.matches;
const mobileNavQuery = window.matchMedia("(max-width: 900px)");
const darkThemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
const HEADER_SOLID_AT = 12;
const RESTORE_MIN = 64;
let restoreInFlight = false;
let activeProjectFlip = null;

function resetProjectHandoff() {
  activeProjectFlip?.abort();
  try { sessionStorage.removeItem("project-image-handoff"); } catch (_) { /* Ignore */ }
  document.documentElement.classList.remove("project-flip-pending", "project-flip-running", "project-flip-continuation");
  document.querySelector(".project-hero-media")?.classList.add("project-flip-complete");
  document.querySelector(".project-flip-clone")?.remove();
  document.querySelector(".project-flip-wrap")?.remove();
  document.querySelector(".project-flip-shadow")?.remove();
  window.clearTimeout(window.__projectFlipAbort);
}

installNavigationGuard({ document, window, resetHandoff: resetProjectHandoff });
installHeaderSelection({ document, window });
// Registered before project motion, which looks for the staged photo when it
// decides how to dim the outgoing page.
document.addEventListener("astro:before-preparation", (event) => stageTraverseHandoff(event));
installProjectMotion(motionQuery);
installSectionDestinationCover({ document, window, storage: sessionStorage });

function writePageScroll(y) {
  try {
    sessionStorage.setItem("portfolio-scroll-y", JSON.stringify({
      path: location.pathname,
      y,
      t: Date.now(),
    }));
  } catch (_) { /* Ignore */ }
}

function astroHistoryState(y) {
  const current = history.state && typeof history.state === "object" ? history.state : {};
  return {
    index: typeof current.index === "number" ? current.index : 0,
    ...current,
    scrollX: 0,
    scrollY: y,
  };
}

function writeHistoryScroll(y, stripHash = false) {
  const url = stripHash && location.hash && location.hash !== "#"
    ? `${location.pathname}${location.search}`
    : location.href;
  try {
    history.replaceState(astroHistoryState(y), "", url);
  } catch (_) { /* Ignore */ }
}

function clearAtTopLeftovers() {
  try {
    sessionStorage.removeItem("portfolio-scroll");
  } catch (_) { /* Ignore */ }
  writeHistoryScroll(0, true);
}

function pageScrollY() {
  const root = document.documentElement;
  if (root.classList.contains("cmdk-open")) {
    const locked = Number.parseFloat(root.style.getPropertyValue("--cmdk-lock-y"));
    if (Number.isFinite(locked)) return Math.abs(locked);
  }
  return window.scrollY;
}

function persistPageScroll(options = {}) {
  if (!options.force && (restoreInFlight || document.documentElement.classList.contains("hash-pending") || document.documentElement.classList.contains("cmdk-open"))) {
    return;
  }
  const y = Math.round(pageScrollY());
  if (y <= HEADER_SOLID_AT) {
    writePageScroll(0);
    clearAtTopLeftovers();
    return;
  }
  writePageScroll(y);
}

document.addEventListener("astro:after-swap", () => {
  document.documentElement.classList.add("js");
  setTheme(resolveTheme());
});
document.addEventListener("astro:before-preparation", () => {
  clearLightingCue();
  if (document.body.classList.contains("project-page") &&
      (document.documentElement.classList.contains("project-flip-pending") ||
       document.documentElement.classList.contains("project-flip-running"))) resetProjectHandoff();
});

let sessionTheme = null;
function readStoredTheme() {
  if (sessionTheme) return sessionTheme;
  try {
    const stored = localStorage.getItem("portfolio-theme");
    return stored === "dark" || stored === "light" ? stored : null;
  } catch (_) {
    return null;
  }
}

function writeStoredTheme(theme) {
  sessionTheme = theme;
  try {
    localStorage.setItem("portfolio-theme", theme);
  } catch (_) {
    return;
  }
}

function resolveTheme() {
  const stored = readStoredTheme();
  if (stored === "dark" || stored === "light") return stored;
  return darkThemeQuery.matches ? "dark" : "light";
}

const DEFAULT_THEME_COLORS = { light: "#E8E6E1", dark: "#1c1c1d" };
const LIGHT_DIM_MS = 480;
const LIGHT_RAISE_MS = 320;
let lightingTimer = 0;

function themeColorsForSurface() {
  return DEFAULT_THEME_COLORS;
}

function lightingMotionAllowed() {
  return !prefersReducedMotion() && !document.hidden;
}

function journeyOnscreen(node) {
  if (!node) return false;
  const rect = node.getBoundingClientRect();
  const view = window.innerHeight || 0;
  return rect.bottom > 0 && rect.top < view;
}

function lightingStage(journey) {
  if (!journey) return null;
  const media = journey.querySelector(".project-journey-media");
  const still = journey.querySelector(".journey-intro-still");
  if (media && media.offsetWidth > 0 && media.offsetHeight > 0) return media;
  if (still && still.offsetWidth > 0 && still.offsetHeight > 0) return still;
  return null;
}

function clearLightingCue() {
  window.clearTimeout(lightingTimer);
  lightingTimer = 0;
  const root = document.documentElement;
  root.classList.remove("is-lighting");
  root.style.removeProperty("--lighting-ms");
  document.querySelector("[data-journey]")?.classList.remove("is-dimming", "is-raising");
}

function playLightingCue(nextTheme) {
  window.clearTimeout(lightingTimer);
  lightingTimer = 0;
  if (!lightingMotionAllowed()) {
    clearLightingCue();
    return;
  }
  const goingDark = nextTheme === "dark";
  const duration = goingDark ? LIGHT_DIM_MS : LIGHT_RAISE_MS;
  const root = document.documentElement;
  root.style.setProperty("--lighting-ms", `${duration}ms`);
  root.classList.add("is-lighting");
  const journey = document.querySelector(".home-story [data-journey]");
  const reversing = Boolean(journey?.classList.contains("is-dimming") || journey?.classList.contains("is-raising"));
  journey?.classList.remove("is-dimming", "is-raising");
  const stage = lightingStage(journey);
  if (journey && stage && journeyOnscreen(stage) && !journey.classList.contains("is-tuning")) {
    if (reversing) void journey.offsetWidth;
    journey.classList.toggle("is-dimming", goingDark);
    journey.classList.toggle("is-raising", !goingDark);
  }
  lightingTimer = window.setTimeout(clearLightingCue, duration + 40);
}

function setTheme(theme, options = {}) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  const previousTheme = document.documentElement.dataset.theme;
  const changed = Boolean(previousTheme) && previousTheme !== nextTheme;
  document.documentElement.dataset.theme = nextTheme;
  themeToggle?.setAttribute("aria-pressed", String(nextTheme === "dark"));
  if (themeToggle) {
    themeToggle.setAttribute("aria-label", nextTheme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  }
  const themeColors = themeColorsForSurface();
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", themeColors[nextTheme]);
  });
  if (changed && options.cue) playLightingCue(nextTheme);
  else if (!options.cue) clearLightingCue();
  if (changed) {
    window.dispatchEvent(new CustomEvent("portfolio:theme-change", {
      detail: { theme: nextTheme },
    }));
  }
}

setTheme(resolveTheme());

// Navigate hash-less, then restore the hash after load (avoids Arc's hash-scroll snap)
function resolveHashTarget(hash = window.location.hash) {
  if (!hash || hash === "#") return null;
  const id = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!id) return null;
  try {
    const decoded = decodeURIComponent(id);
    return document.getElementById(decoded) || document.querySelector(`#${CSS.escape(decoded)}`);
  } catch (_) {
    return document.getElementById(id);
  }
}

function pinnedSection(target) {
  if (!document.body.classList.contains("seams-ready")) return null;
  const stage = target.closest?.("[data-seam-stage]");
  return stage && stage !== target ? stage.closest("[data-seam]") : null;
}

function stickyInset(stage) {
  return Number.parseFloat(getComputedStyle(stage.parentElement).top) || 0;
}

function hashScrollY(target) {
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const section = pinnedSection(target);
  if (section) {
    // A pinned stage has no fixed document position. Measure from its track,
    // at the point where the section has finished opening.
    const opened = hashScrollY(section);
    const stage = section.querySelector("[data-seam-stage]");
    const inset = target.getBoundingClientRect().top - stage.getBoundingClientRect().top;
    const pin = stickyInset(stage);
    const y = opened + Math.max(0, Math.round(inset - margin + pin));
    // Stop where the following section would start to open over the target.
    const next = section.nextElementSibling;
    if (!next?.matches("[data-seam]")) return y;
    return Math.min(y, Math.floor(next.getBoundingClientRect().top + window.scrollY - pin));
  }
  const top = target.getBoundingClientRect().top + window.scrollY;
  return Math.max(0, Math.round(top - margin));
}

function scrollToHash(hash, behavior) {
  const target = resolveHashTarget(hash);
  if (!target) return;
  const chapter = target.dataset?.journeyChapter;
  if (chapter && target.closest("[data-journey]")?.dataset.journeyLive === "1") {
    document.dispatchEvent(new CustomEvent("portfolio:journey-hash", { detail: { id: chapter, smooth: behavior === "smooth" } }));
    return;
  }
  const y = hashScrollY(target);
  if (behavior === "auto") {
    window.scrollTo(0, y);
    syncHeaderSolid();
    return;
  }
  if (pinnedSection(target)) window.scrollTo({ top: y, behavior });
  else target.scrollIntoView({ behavior, block: "start" });
}

function focusHashTarget(hash) {
  const target = resolveHashTarget(hash);
  if (!target) return;
  target.focus({ preventScroll: true });
}

function whenLayoutReady(offsetY) {
  const fonts = document.fonts?.ready
    ? Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 500)),
      ])
    : Promise.resolve();

  const imagesAbove = Array.from(document.images).filter((img) => {
    if (!img.getAttribute("src") || img.complete) return false;
    if (img.closest("#project-flip-stage")) return false;
    return img.getBoundingClientRect().top + window.scrollY < offsetY;
  });

  const images = imagesAbove.length
    ? Promise.race([
        Promise.all(
          imagesAbove.map(
            (img) =>
              new Promise((resolve) => {
                img.addEventListener("load", resolve, { once: true });
                img.addEventListener("error", resolve, { once: true });
              })
          )
        ),
        new Promise((resolve) => window.setTimeout(resolve, 700)),
      ])
    : Promise.resolve();

  return Promise.all([fonts, images]);
}

function restoreHashOnUrl(hash) {
  if (!hash || hash === "#") return;
  const nextHash = hash.charAt(0) === "#" ? hash : `#${hash}`;
  try {
    history.replaceState(astroHistoryState(window.scrollY), "", `${location.pathname}${location.search}${nextHash}`);
  } catch (_) { /* Ignore */ }
}

function pinScrollRestoration() {
  try {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  } catch (_) { /* Ignore */ }
}

function pinTop() {
  window.scrollTo(0, 0);
  syncHeaderSolid();
}

function revealRestoredScroll() {
  window.requestAnimationFrame(() => {
    // Reconcile fixed artwork at the destination before removing the cover.
    // A scheduled scroll paint may otherwise run after the first visible frame.
    document.dispatchEvent(new CustomEvent("portfolio:section-navigation-settle", { detail: {} }));
    syncHeaderSolid();
    document.documentElement.classList.remove("hash-pending");
    restoreInFlight = false;
    delete window.__portfolioRestoringScroll;
    document.dispatchEvent(new Event("portfolio:scroll-restored"));
    pinScrollRestoration();
    schedulePageReveals();
  });
}

function finishRestoreTo(y, hash, chapter = false, projectsTop) {
  // Enhanced chapters share a DOM aperture; their scroll destinations belong
  // to the journey controller. Stored history positions still restore verbatim.
  const restorePosition = () => {
    const target = chapter ? resolveHashTarget(hash) : null;
    if (target?.dataset?.journeyChapter && target.closest('[data-journey]')?.dataset.journeyLive === '1') scrollToHash(hash, 'auto');
    else {
      const projects = Number.isFinite(projectsTop) && document.getElementById("projects");
      // Resolve the new layout before reading scrollY, which may be clamped
      // or adjusted by scroll anchoring when the journey changes height.
      const top = projects ? projects.getBoundingClientRect().top + window.scrollY - projectsTop : y;
      window.scrollTo({ top, behavior: "instant" });
    }
  };
  restorePosition();
  restoreHashOnUrl(hash);
  window.requestAnimationFrame(() => {
    restorePosition();
    writeHistoryScroll(window.scrollY);
    persistPageScroll({ force: true });
    revealRestoredScroll();
  });
}

function readStoredScrollRecord() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("portfolio-scroll-y") || "null");
    if (saved && saved.path === location.pathname && typeof saved.y === "number") {
      return saved;
    }
  } catch (_) { /* Ignore */ }
  return null;
}

function readStoredScrollY() {
  return readStoredScrollRecord()?.y ?? 0;
}

function holdPinTop() {
  const pin = () => {
    if (restoreInFlight || document.documentElement.classList.contains("hash-pending")) return;
    if (readStoredScrollRecord() && readStoredScrollY() > RESTORE_MIN) return;
    if (window.scrollY > RESTORE_MIN) return;
    pinTop();
  };
  pin();
  window.requestAnimationFrame(() => {
    pin();
    window.requestAnimationFrame(() => {
      pin();
      schedulePageReveals();
    });
  });
}

function lockHashScrollOnLoad() {
  if (restoreInFlight) return;

  const historyScroll = window.__portfolioHistoryScroll;
  delete window.__portfolioHistoryScroll;
  if (historyScroll) {
    restoreInFlight = true;
    // The journey boots on page-load and changes the height above the cards.
    requestAnimationFrame(() => finishRestoreTo(historyScroll.y, "", false, historyScroll.projectsTop));
    return;
  }

  const explicitDestination = window.__portfolioExplicitHash === true;
  delete window.__portfolioExplicitHash;
  let pendingHash = window.__portfolioHash || "";
  delete window.__portfolioHash;
  let pendingY = Number(window.__portfolioScrollY) || 0;
  delete window.__portfolioScrollY;
  if (explicitDestination) pendingY = 0;
  if (!pendingHash) {
    try {
      pendingHash = sessionStorage.getItem("portfolio-scroll") || "";
      sessionStorage.removeItem("portfolio-scroll");
    } catch (_) { /* Ignore */ }
  }

  const hasCover = document.documentElement.classList.contains("hash-pending");
  if (!pendingY && hasCover && !explicitDestination) pendingY = readStoredScrollY();

  const flipPending = document.documentElement.classList.contains("project-flip-pending");
  const stored = readStoredScrollRecord();
  const storedAtTop = stored !== null && stored.y <= RESTORE_MIN;
  const usableY = pendingY > RESTORE_MIN && !flipPending;
  const usableHash = Boolean(pendingHash && pendingHash !== "#" && (hasCover || !storedAtTop));

  pinScrollRestoration();

  if (usableY) {
    restoreInFlight = true;
    window.__portfolioRestoringScroll = true;
    whenLayoutReady(pendingY).then(() => finishRestoreTo(pendingY, pendingHash && pendingHash !== "#" ? pendingHash : ""));
    return;
  }

  if (usableHash) {
    const target = resolveHashTarget(pendingHash);
    if (!target) {
      restoreHashOnUrl(pendingHash);
      document.documentElement.classList.remove("hash-pending");
      holdPinTop();
      return;
    }

    restoreInFlight = true;
    window.__portfolioRestoringScroll = true;
    whenLayoutReady(hashScrollY(target)).then(() => finishRestoreTo(hashScrollY(target), pendingHash, Boolean(target.dataset?.journeyChapter)));
    return;
  }

  document.documentElement.classList.remove("hash-pending");
  if (!stored || stored.y <= RESTORE_MIN) {
    holdPinTop();
  } else {
    schedulePageReveals();
  }
}

lockHashScrollOnLoad();
document.addEventListener("astro:page-load", lockHashScrollOnLoad);
window.addEventListener("pageshow", (event) => {
  pinScrollRestoration();
  if (event.persisted) {
    restoreInFlight = false;
    delete window.__portfolioRestoringScroll;
    document.documentElement.classList.remove("hash-pending");
  }
  const stored = readStoredScrollRecord();
  if ((!stored || stored.y <= RESTORE_MIN) && !window.__portfolioHash) {
    holdPinTop();
    return;
  }
  schedulePageReveals();
});

// Deterministic image-only FLIP handoff. Source image + framed bounds survive
// navigation through sessionStorage; a document-relative clone and shadow then
// travel into the real hero image/frame. Return trips start after scroll restoration.
// The source clone lives in an Astro-persisted stage so it survives the
// client-router body swap; the destination animation starts after that swap.
const initializedProjectCards = new WeakSet();
const PROJECT_LINKS = "a.project-card[href^='project-'], a.project-card[href^='/project-'], a.project-next[href^='/project-'], a.workshop-rtos-link[href^='/project-']";

// Capture the link's cover photo and stage a persisted clone of it, so the
// destination page can fly it into its hero. Returns false when the link has
// no usable photo.
function stageProjectHandoff(card) {
  const picture = card.querySelector("picture[data-project-cover]");
  const image = picture?.querySelector("img");
  if (!picture || !image) return false;
  if (!image.complete || !image.naturalWidth) return false;
  // A second selection replaces any unfinished flight before capturing its source.
  resetProjectHandoff();
  const imageBox = image.getBoundingClientRect();
  const aperture = picture.getBoundingClientRect();
  const imageRect = { left: aperture.left, top: aperture.top, width: aperture.width, height: aperture.height };
  const sourceImageRect = { left: imageBox.left, top: imageBox.top, width: imageBox.width, height: imageBox.height };
  // Evidence border lives on the featured wrap (impedance) or the card itself.
  // Inflate the image box so the flying shadow starts as a real framed unit.
  const frameSource = card.closest(".project-card-wrap.featured") || card;
  const frameStyle = getComputedStyle(frameSource);
  const borderTop = parseFloat(frameStyle.borderTopWidth) || 0;
  const borderRight = parseFloat(frameStyle.borderRightWidth) || 0;
  const borderBottom = parseFloat(frameStyle.borderBottomWidth) || 0;
  const borderLeft = parseFloat(frameStyle.borderLeftWidth) || 0;
  const frameRect = {
    left: imageRect.left - borderLeft,
    top: imageRect.top - borderTop,
    width: imageRect.width + borderLeft + borderRight,
    height: imageRect.height + borderTop + borderBottom,
  };
  const style = getComputedStyle(image);
  const handoff = {
    kind: card.classList.contains("project-next") ? "continuation" : "card",
    path: new URL(card.href, location.href).pathname,
    src: image.currentSrc || image.src,
    alt: image.alt,
    rect: imageRect,
    sourceImageRect,
    frameRect,
    objectPosition: style.objectPosition,
    filter: style.filter,
    time: Date.now(),
  };
  try {
    sessionStorage.setItem("project-image-handoff", JSON.stringify(handoff));
  } catch (_) { return false; }

  const stage = document.getElementById("project-flip-stage") || document.body;
  stage.querySelector(".project-flip-clone")?.remove();
  stage.querySelector(".project-flip-shadow")?.remove();
  const clone = document.createElement("img");
  clone.className = "project-flip-clone";
  clone.src = handoff.src;
  clone.alt = "";
  clone.setAttribute("aria-hidden", "true");
  clone.width = Math.max(1, Math.round(sourceImageRect.width));
  clone.height = Math.max(1, Math.round(sourceImageRect.height));
  clone.style.objectPosition = handoff.objectPosition || "50% 50%";
  clone.style.filter = handoff.filter || "none";
  clone.style.left = `${window.scrollX + sourceImageRect.left}px`;
  clone.style.top = `${window.scrollY + sourceImageRect.top}px`;
  clone.style.width = `${sourceImageRect.width}px`;
  clone.style.height = `${sourceImageRect.height}px`;
  clone.style.clipPath = `inset(${Math.max(0, imageRect.top-sourceImageRect.top)}px ${Math.max(0, sourceImageRect.left+sourceImageRect.width-imageRect.left-imageRect.width)}px ${Math.max(0, sourceImageRect.top+sourceImageRect.height-imageRect.top-imageRect.height)}px ${Math.max(0, imageRect.left-sourceImageRect.left)}px)`;
  const shadow = document.createElement("span");
  shadow.className = "project-flip-shadow";
  shadow.setAttribute("aria-hidden", "true");
  shadow.style.left = `${window.scrollX + frameRect.left}px`;
  shadow.style.top = `${window.scrollY + frameRect.top}px`;
  shadow.style.width = `${frameRect.width}px`;
  shadow.style.height = `${frameRect.height}px`;
  stage.append(shadow, clone);
  return true;
}

// Browser back/forward into a project plays the same flight as a click, from
// the visible link to that project. Only when the project was last left at its
// top: the flight lands on the hero, and a deeper saved position must win.
function stageTraverseHandoff(event) {
  if (prefersReducedMotion() || event.navigationType !== "traverse") return;
  const to = event.to.pathname;
  if (event.from.pathname === to || !/^\/project-/.test(to)) return;
  const savedY = Number(history.state?.scrollY) || 0;
  if (savedY > RESTORE_MIN) return;
  const visible = (card) => {
    const image = card.querySelector("picture[data-project-cover] img");
    if (!image || getComputedStyle(image).visibility !== "visible") return false;
    const rect = image.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
  };
  const card = [...document.querySelectorAll(PROJECT_LINKS)]
    .find((link) => new URL(link.href, location.href).pathname === to && visible(link));
  if (card) stageProjectHandoff(card);
}

const setupProjectCards = () => {
  document.querySelectorAll(PROJECT_LINKS).forEach((card) => {
    if (initializedProjectCards.has(card)) return;
    initializedProjectCards.add(card);
    let prefetched = false;
    let prefetchTimer = 0;
    const prefetch = () => {
      if (prefetched) return;
      prefetched = true;
      const href = new URL(card.href, location.href).pathname;
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.href = href;
      link.as = "document";
      document.head.appendChild(link);
    };
    card.addEventListener("pointerenter", () => {
      prefetchTimer = window.setTimeout(prefetch, 120);
    }, { passive: true });
    card.addEventListener("pointerleave", () => window.clearTimeout(prefetchTimer), { passive: true });
    card.addEventListener("focusin", prefetch, { once: true });
    card.addEventListener("touchstart", prefetch, { once: true, passive: true });

    card.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (card.target && card.target !== "_self") return;
      if (card.classList.contains("project-card--personal")) {
        const projects = card.closest("#projects");
        if (projects) {
          const y = window.scrollY;
          const top = projects.getBoundingClientRect().top;
          try { history.replaceState({ ...astroHistoryState(y), portfolioProjectsPosition: { y, top } }, ""); }
          catch (_) { /* The router still records the absolute scroll position. */ }
        }
      }
      if (prefersReducedMotion()) return;
      // The project opens on the front photo. A turning or reversed board
      // cannot supply a matching starting rectangle for that image.
      if (card.classList.contains("is-flipped") || card.classList.contains("is-turning")) return;
      stageProjectHandoff(card);
    });
  });
};

const runProjectFlipDestination = () => {
  if (prefersReducedMotion()) { resetProjectHandoff(); return; }
  if (document.body.classList.contains("project-page")) {
    const target = document.querySelector(".project-hero-media");
    const targetImage = target?.querySelector("img");
    let handoff = null;
    try {
      handoff = JSON.parse(sessionStorage.getItem("project-image-handoff") || "null");
      sessionStorage.removeItem("project-image-handoff");
    } catch (_) { /* Normal arrival */ }
    const valid = target && targetImage && handoff?.path === location.pathname && Date.now() - handoff.time < 5000;
    if (!valid) {
      document.documentElement.classList.remove("project-flip-pending");
    } else {
    activeProjectFlip?.abort();
    const flight = new AbortController();
    activeProjectFlip = flight;
    const animations = [];
    document.documentElement.classList.toggle("project-flip-continuation", handoff.kind === "continuation");
    document.documentElement.classList.add("project-flip-pending");
    window.clearTimeout(window.__projectFlipAbort);
    window.__projectFlipAbort = window.setTimeout(resetProjectHandoff, 2500);
    const interrupt = () => flight.abort();
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
    const imageStart = handoff.rect;
    const frameStart = handoff.frameRect || handoff.rect;
    let clone = document.querySelector(".project-flip-clone");
    let shadow = document.querySelector(".project-flip-shadow");
    if (!clone) {
      clone = document.createElement("img");
      clone.className = "project-flip-clone";
      clone.src = handoff.src;
      clone.alt = "";
      clone.setAttribute("aria-hidden", "true");
      clone.width = Math.max(1, Math.round(imageStart.width));
      clone.height = Math.max(1, Math.round(imageStart.height));
      clone.style.objectPosition = handoff.objectPosition || "50% 50%";
      clone.style.left = `${window.scrollX + imageStart.left}px`;
      clone.style.top = `${window.scrollY + imageStart.top}px`;
      clone.style.width = `${imageStart.width}px`;
      clone.style.height = `${imageStart.height}px`;
      (document.getElementById("project-flip-stage") || document.body).appendChild(clone);
    }
    clone.style.filter = handoff.filter || "none";
    if (!shadow) {
      shadow = document.createElement("span");
      shadow.className = "project-flip-shadow";
      shadow.setAttribute("aria-hidden", "true");
      shadow.style.left = `${window.scrollX + frameStart.left}px`;
      shadow.style.top = `${window.scrollY + frameStart.top}px`;
      shadow.style.width = `${frameStart.width}px`;
      shadow.style.height = `${frameStart.height}px`;
      clone.parentNode?.insertBefore(shadow, clone);
    }

    flight.signal.addEventListener("abort", () => {
      animations.forEach(animation => animation.cancel());
      clone.remove();
      shadow.remove();
      document.querySelector(".project-flip-wrap")?.remove();
      target.classList.add("project-flip-complete");
      if (activeProjectFlip === flight) {
        activeProjectFlip = null;
        document.documentElement.classList.remove("project-flip-pending", "project-flip-running", "project-flip-continuation");
        window.clearTimeout(window.__projectFlipAbort);
      }
    }, { once: true });

    // Solve the y for progress x on the flip's cubic-bezier so keyframes can be
    // pre-eased. Both wrapper and counter-scaled image sample the same eased
    // values, keeping them in sync (WAAPI easing can't invert a scale).
    const easeAt = (x) => {
      const [x1, y1, x2, y2] = [.16, 1, .3, 1];
      const bx = (t) => 3 * t * (1 - t) * ((1 - t) * x1 + t * x2) + t * t * t;
      const by = (t) => 3 * t * (1 - t) * ((1 - t) * y1 + t * y2) + t * t * t;
      let lo = 0, hi = 1, t = x;
      for (let i = 0; i < 24; i++) {
        if (bx(t) < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return by(t);
    };

    const parsePosition = (value) => {
      const parts = String(value || "50% 50%").trim().split(/\s+/);
      const toFrac = (part) => {
        if (part === "left" || part === "top") return 0;
        if (part === "right" || part === "bottom") return 1;
        if (part === "center" || part === undefined) return .5;
        const n = parseFloat(part);
        return part.endsWith("%") && Number.isFinite(n) ? n / 100 : .5;
      };
      return [toFrac(parts[0]), toFrac(parts[1])];
    };

    // object-fit: cover geometry for a box: uniform scale + object-position offset.
    const coverFit = (natW, natH, box, position) => {
      const k = Math.max(box.width / natW, box.height / natH);
      const [fx, fy] = parsePosition(position);
      return { k, ox: (box.width - natW * k) * fx, oy: (box.height - natH * k) * fy };
    };

    const reveal = () => {
      if (flight.signal.aborted || !clone.isConnected || !target.isConnected || handoff.path !== location.pathname) return;
      const sx = window.scrollX;
      const sy = window.scrollY;
      const imageEnd = targetImage.getBoundingClientRect();
      const frameEnd = target.getBoundingClientRect();
      const startObjectPosition = handoff.objectPosition || "50% 50%";
      const endObjectPosition = getComputedStyle(targetImage).objectPosition;
      document.documentElement.classList.remove("project-flip-pending");
      document.documentElement.classList.add("project-flip-running");
      // The head-script abort net only guards against a flip that never starts;
      // once the animation is running it must not yank the clone mid-flight.
      window.clearTimeout(window.__projectFlipAbort);
      if (typeof clone.animate !== "function") {
        target.classList.add("project-flip-complete");
        clone.remove();
        shadow.remove();
        if (target.isConnected && handoff.path === location.pathname) {
          document.documentElement.classList.remove("project-flip-running");
          window.clearTimeout(window.__projectFlipAbort);
        }
        activeProjectFlip = null;
        document.documentElement.classList.remove("project-flip-continuation");
        return;
      }
      // Compositor-only FLIP: a clipping wrapper scales from the card box into the
      // hero box while the inner image counter-scales, so the object-fit crop
      // interpolates without stretching and survives main-thread long tasks.
      const natW = clone.naturalWidth || imageEnd.width;
      const natH = clone.naturalHeight || imageEnd.height;
      const sourceImage = handoff.sourceImageRect || imageStart;
      const startFit = coverFit(natW, natH, sourceImage, startObjectPosition);
      startFit.ox += sourceImage.left - imageStart.left;
      startFit.oy += sourceImage.top - imageStart.top;
      const endFit = coverFit(natW, natH, imageEnd, endObjectPosition);
      const wrap = document.createElement("span");
      wrap.className = "project-flip-wrap";
      wrap.setAttribute("aria-hidden", "true");
      wrap.style.left = `${sx + imageEnd.left}px`;
      wrap.style.top = `${sy + imageEnd.top}px`;
      wrap.style.width = `${imageEnd.width}px`;
      wrap.style.height = `${imageEnd.height}px`;
      clone.style.left = "0";
      clone.style.top = "0";
      clone.style.width = `${natW * endFit.k}px`;
      clone.style.height = `${natH * endFit.k}px`;
      clone.style.objectPosition = "0 0";
      clone.style.clipPath = "none";
      clone.parentNode?.insertBefore(wrap, clone);
      wrap.appendChild(clone);

      const scaleXStart = imageStart.width / imageEnd.width;
      const scaleYStart = imageStart.height / imageEnd.height;
      const frames = 30;
      const wrapFrames = [];
      const imgFrames = [];
      const shadowFrames = [];
      for (let i = 0; i <= frames; i++) {
        const e = easeAt(i / frames);
        const lerp = (a, b) => a + (b - a) * e;
        const gx = lerp(scaleXStart, 1);
        const gy = lerp(scaleYStart, 1);
        wrapFrames.push({
          offset: i / frames,
          transform: `translate(${lerp(imageStart.left - imageEnd.left, 0)}px, ${lerp(imageStart.top - imageEnd.top, 0)}px) scale(${gx}, ${gy})`,
        });
        const k = lerp(startFit.k, endFit.k) / endFit.k;
        imgFrames.push({
          offset: i / frames,
          transform: `translate(${lerp(startFit.ox, endFit.ox) / gx}px, ${lerp(startFit.oy, endFit.oy) / gy}px) scale(${k / gx}, ${k / gy})`,
        });
        shadowFrames.push({
          offset: i / frames,
          transform: `translate(${lerp(frameStart.left - frameEnd.left, 0)}px, ${lerp(frameStart.top - frameEnd.top, 0)}px) scale(${lerp(frameStart.width / frameEnd.width, 1)}, ${lerp(frameStart.height / frameEnd.height, 1)})`,
        });
      }
      shadow.style.left = `${sx + frameEnd.left}px`;
      shadow.style.top = `${sy + frameEnd.top}px`;
      shadow.style.width = `${frameEnd.width}px`;
      shadow.style.height = `${frameEnd.height}px`;
      const timing = { duration: handoff.kind === "continuation" ? 420 : 560, easing: "linear", fill: "forwards" };
      const heading = document.querySelector(".project-hero-intro h1");
      if (heading && handoff.kind === "card") {
        // Measure actual line breaks without splitting the accessible heading.
        const lines = Math.max(1, Math.round(heading.offsetHeight / parseFloat(getComputedStyle(heading).lineHeight)));
        const mask = Array.from({ length: lines + 1 }, (_, i) => ({
          clipPath: `inset(-10% -5% ${i === lines ? -10 : 100 - i * 100 / lines}% -5%)`,
          easing: "cubic-bezier(.25,.65,.35,1)"
        }));
        animations.push(heading.animate(mask, { delay: 150, duration: 290, fill: "backwards" }));
      }
      const animation = wrap.animate(wrapFrames, timing);
      const imageAnimation = clone.animate(imgFrames, timing);
      const shadowAnimation = shadow.animate(shadowFrames, timing);
      const shadowFade = shadow.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 180, easing: "ease-out", fill: "forwards" }
      );
      animations.push(animation, imageAnimation, shadowAnimation, shadowFade);
      let settled = false;
      const cleanup = async () => {
        if (settled || flight.signal.aborted) return;
        settled = true;
        await (targetImage.decode?.().catch(() => undefined) || Promise.resolve());
        if (flight.signal.aborted) return;
        target.classList.add("project-flip-complete");
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (flight.signal.aborted) return;
        wrap.remove();
        clone.remove();
        shadow.remove();
        if (target.isConnected && handoff.path === location.pathname) {
          document.documentElement.classList.remove("project-flip-running", "project-flip-continuation");
          window.clearTimeout(window.__projectFlipAbort);
        }
        if (activeProjectFlip === flight) activeProjectFlip = null;
        for (const type of inputs) window.removeEventListener(type, interrupt);
        window.removeEventListener("resize", finishEarly);
        window.removeEventListener("orientationchange", finishEarly);
      };
      const finishEarly = () => {
        if (settled) return;
        animation.finish();
        imageAnimation.finish();
        shadowAnimation.finish();
      };

      window.addEventListener("resize", finishEarly, { passive: true, signal: flight.signal });
      window.addEventListener("orientationchange", finishEarly, { passive: true, signal: flight.signal });
      animation.finished.then(cleanup, cleanup);
    };

    if (typeof clone.animate === "function") {
      for (const type of inputs) window.addEventListener(type, interrupt, { passive: true, signal: flight.signal });
    }
    const decodeClone = clone.decode?.().catch(() => undefined) || Promise.resolve();
    decodeClone.then(() => {
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    });
    }
  }
};

// The photograph already supplies this transition. Avoid freezing it beneath
// a second, full-document snapshot during the router's swap.
const skipContinuationSnapshot = (event) => {
  if (prefersReducedMotion() || event.signal.aborted || event.navigationType === "traverse") return;
  try {
    const handoff = JSON.parse(sessionStorage.getItem("project-image-handoff") || "null");
    if (handoff?.kind === "continuation" && handoff.path === event.to.pathname && Date.now() - handoff.time < 5000) {
      // Skipping intentionally rejects ready; consume that expected AbortError.
      event.viewTransition?.ready?.catch(() => undefined);
      event.viewTransition?.skipTransition();
    }
  } catch (_) { /* A normal navigation remains available without stored geometry. */ }
};
document.addEventListener("astro:before-swap", skipContinuationSnapshot);

setupProjectCards();
runProjectFlipDestination();
document.addEventListener("astro:page-load", setupProjectCards);
document.addEventListener("astro:after-swap", runProjectFlipDestination);

motionQuery.addEventListener?.("change", (event) => {
  if (event.matches) resetProjectHandoff();
});

const sectionNavigation = createSectionNavigation({
  document, window, reduced: motionQuery,
  updateHistory: url => window.location.hash === url.hash ? undefined : navigate(url.href, { state: history.state || {} }),
  move: hash => scrollToHash(hash, "auto"),
  reveal: () => { syncHeaderSolid(); armPageReveals(); },
});

document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!link || event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.target && link.target !== "_self") return;

  let url;
  try {
    url = new URL(link.href, window.location.href);
  } catch (_) {
    return;
  }
  if (url.origin !== window.location.origin) return;
  if (!url.hash || url.hash === "#") return;

  if (url.pathname === window.location.pathname) {
    const target = resolveHashTarget(url.hash);
    if (!target) return;
    event.preventDefault();
    if (link.dataset.navItem && link.closest(".site-header")) {
      setMobileMenuState(false);
      void sectionNavigation.go(url, link.dataset.navItem);
      return;
    }
    if (window.location.hash !== url.hash) {
      // Let Astro own its history index as well as the visible address.
      void navigate(url.href, { state: history.state || {} });
    }
    scrollToHash(url.hash, prefersReducedMotion() ? "auto" : "smooth");
    if (link.classList.contains("skip-link")) focusHashTarget(url.hash);
    setMobileMenuState(false);
    return;
  }

  event.preventDefault();
  try {
    sessionStorage.setItem("portfolio-scroll", url.hash);
    void navigate(`${url.pathname}${url.search}`, { sourceElement: link });
  } catch (_) {
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
  }
}, { capture: true });

window.addEventListener("hashchange", () => {
  if (!window.location.hash || window.location.hash === "#") return;
  if (sectionNavigation.active) return;
  if (document.documentElement.classList.contains("hash-pending")) return;
  scrollToHash(window.location.hash, prefersReducedMotion() ? "auto" : "smooth");
});

let mobileMenuCloseTimer = 0;
let mobileMenuOpenFrame = 0;
function setMobileMenuState(open) {
  if (!navLinks || !navToggle) return;
  if (!open && navLinks.classList.contains("is-closing")) return;
  window.clearTimeout(mobileMenuCloseTimer);
  cancelAnimationFrame(mobileMenuOpenFrame);
  mobileMenuOpenFrame = 0;
  if (mobileNavQuery.matches && !prefersReducedMotion()) {
    if (open) {
      navLinks.hidden = false;
      navLinks.classList.remove("is-closing");
      mobileMenuOpenFrame = requestAnimationFrame(() => {
        mobileMenuOpenFrame = 0;
        if (navToggle.getAttribute("aria-expanded") === "true") navLinks.classList.add("open");
      });
    } else if (navLinks.classList.contains("open")) {
      navLinks.classList.remove("open");
      navLinks.classList.add("is-closing");
      mobileMenuCloseTimer = window.setTimeout(() => {
        navLinks.hidden = true;
        navLinks.classList.remove("is-closing");
      }, 170);
    } else {
      navLinks.hidden = true;
    }
  } else {
    navLinks.classList.toggle("open", open);
    navLinks.hidden = mobileNavQuery.matches && !open;
  }
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  if (!open && mobileNavQuery.matches && navLinks.contains(document.activeElement)) {
    navToggle.focus({ preventScroll: true });
  }
  navLinks.inert = mobileNavQuery.matches && !open;
  document.querySelectorAll("body > main, body > footer, body > noscript").forEach((element) => {
    element.inert = mobileNavQuery.matches && open;
  });
  document.querySelectorAll(".brand, .cmdk-chip").forEach((element) => {
    element.inert = mobileNavQuery.matches && open;
  });
}

function syncNavigationMode() {
  if (!navLinks || !navToggle) return;
  if (mobileNavQuery.matches) {
    setMobileMenuState(navLinks.classList.contains("open"));
  } else {
    window.clearTimeout(mobileMenuCloseTimer);
    navLinks.hidden = false;
    navLinks.classList.remove("open", "is-closing");
    setMobileMenuState(false);
  }
}

if (mobileNavQuery.addEventListener) {
  mobileNavQuery.addEventListener("change", syncNavigationMode);
} else {
  mobileNavQuery.addListener(syncNavigationMode);
}

const initializedNavToggles = new WeakSet();
const initializedNavLists = new WeakSet();
const initializedThemeToggles = new WeakSet();

let headerSolidRaf = 0;

function syncHeaderSolid() {
  const header = document.querySelector(".site-header");
  if (!header) return;
  header.classList.toggle("is-solid", pageScrollY() > HEADER_SOLID_AT);
}

function onHeaderScroll() {
  if (pageScrollY() <= HEADER_SOLID_AT) persistPageScroll();
  if (headerSolidRaf) return;
  headerSolidRaf = requestAnimationFrame(() => {
    headerSolidRaf = 0;
    syncHeaderSolid();
    persistPageScroll();
  });
}

window.addEventListener("pagehide", () => persistPageScroll({ force: true }));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    persistPageScroll({ force: true });
    clearLightingCue();
  }
});

window.addEventListener("scroll", onHeaderScroll, { passive: true });

function setupPageChrome() {
  navToggle = document.querySelector(".mobile-toggle");
  navLinks = document.querySelector("#nav-links");
  themeToggle = document.querySelector("[data-theme-toggle]");
  syncNavigationMode();
  setTheme(resolveTheme());
  syncHeaderSolid();

  if (navToggle && !initializedNavToggles.has(navToggle)) {
    initializedNavToggles.add(navToggle);
    navToggle.addEventListener("click", () => {
      const open = navToggle.getAttribute("aria-expanded") !== "true";
      setMobileMenuState(open);
      if (open) navLinks?.querySelector("a[href]")?.focus({ preventScroll: true });
    });
  }

  if (navLinks && !initializedNavLists.has(navLinks)) {
    initializedNavLists.add(navLinks);
    navLinks.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) {
        setMobileMenuState(false);
      }
    });
  }

  if (themeToggle && !initializedThemeToggles.has(themeToggle)) {
    initializedThemeToggles.add(themeToggle);
    themeToggle.addEventListener("click", () => {
      const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      writeStoredTheme(nextTheme);
      setTheme(nextTheme, { cue: true });
    });
  }
  document.documentElement.classList.add("chrome-ready");
}

setupPageChrome();
document.addEventListener("astro:page-load", setupPageChrome);

document.addEventListener("click", (event) => {
  if (!mobileNavQuery.matches || navToggle?.getAttribute("aria-expanded") !== "true") return;
  if (!(event.target instanceof Node)) return;
  if (!navLinks.contains(event.target) && !navToggle?.contains(event.target) && !(event.target instanceof Element && event.target.closest("[data-theme-toggle]"))) {
    setMobileMenuState(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (navToggle?.getAttribute("aria-expanded") !== "true") return;
  if (event.key === "Escape") {
    setMobileMenuState(false);
    navToggle?.focus();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [
    ...navLinks.querySelectorAll("a[href]:not([tabindex='-1']), button:not(:disabled)"),
    document.querySelector("[data-theme-toggle]"),
    navToggle,
  ].filter(Boolean);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

// Follow the OS theme until an explicit choice is made
const syncSystemTheme = (event) => {
  if (readStoredTheme()) return;
  setTheme(event.matches ? "dark" : "light");
};
if (darkThemeQuery.addEventListener) {
  darkThemeQuery.addEventListener("change", syncSystemTheme);
} else {
  darkThemeQuery.addListener(syncSystemTheme);
}
motionQuery.addEventListener("change", () => {
  if (motionQuery.matches) clearLightingCue();
});

console.log(
  "%c[0x0000] Vectors OK\n%c[0x0001] Console attached \u2014 hi, fellow engineer.\nSource: https://github.com/miguel-salv \u00b7 Say hello: msalvacion@cmu.edu",
  "font-family: monospace; font-size: 12px; color: #4d789d; font-weight: bold;",
  "font-family: monospace; font-size: 12px; color: inherit;"
);

// Command palette (Cmd/Ctrl-K): site-wide launcher, loaded on every page
let commandPaletteAbort = null;
function initCommandPalette() {
  commandPaletteAbort?.abort();
  commandPaletteAbort = new AbortController();
  const { signal } = commandPaletteAbort;
  document.querySelectorAll(".cmdk").forEach((overlay) => overlay.remove());
  const navTools = document.querySelector(".nav-tools");
  if (!navTools) return; // Legacy pages without a toolbar opt out

  const isMac = /mac|iphone|ipad|ipod/i.test(navigator.userAgentData?.platform || navigator.userAgent || "");
  const inResume = /\/resume\//.test(location.pathname);
  const homeBase = inResume ? "../" : "/";
  const onIndex = !!document.getElementById("top");

  function go(href, external) {
    const a = document.createElement("a");
    a.href = href;
    if (external) {
      a.target = "_blank";
      a.rel = "noopener";
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const sectionHref = (hash) => (onIndex ? hash : `${homeBase}${hash}`);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    writeStoredTheme(next);
    setTheme(next, { cue: true });
  }

  function copyEmail() {
    const email = "msalvacion@cmu.edu";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(email)
        .then(() => showCopyStatus(`Email copied · ${email}`))
        .catch(() => showCopyStatus(`Couldn’t copy. Email: ${email}`));
    } else {
      showCopyStatus(`Couldn’t copy. Email: ${email}`);
    }
  }

  let copyStatus = null;
  let copyStatusTimer = 0;
  function showCopyStatus(message) {
    if (signal.aborted) return;
    if (!copyStatus) {
      copyStatus = document.createElement("div");
      copyStatus.className = "copy-status";
      copyStatus.setAttribute("role", "status");
      copyStatus.setAttribute("aria-live", "polite");
      document.body.appendChild(copyStatus);
    }
    window.clearTimeout(copyStatusTimer);
    copyStatus.textContent = message;
    copyStatus.classList.remove("is-visible");
    void copyStatus.offsetWidth;
    copyStatus.classList.add("is-visible");
    copyStatusTimer = window.setTimeout(() => copyStatus?.classList.remove("is-visible"), 2600);
  }

  const projectCommands = (window.__portfolioProjects || []).map((project) => ({
    label: project.title,
    tag: "Project",
    group: "Projects",
    featured: true,
    keywords: project.keywords,
    run: () => go(`${homeBase}${project.route.replace(/^\//, "")}`),
  }));

  const commands = [
    ...projectCommands,
    { label: "Resume", tag: "Page", group: "Resume & contact", featured: true, keywords: "cv resume pdf qualifications", run: () => go(`${homeBase}resume/`) },
    { label: "Contact", tag: "Section", group: "Resume & contact", featured: true, keywords: "email mail reach hiring", run: () => go(sectionHref("#contact")) },
    { label: "Projects", tag: "Section", group: "On this site", keywords: "work portfolio builds", run: () => go(sectionHref("#project-matcher")) },
    { label: "Career", tag: "Section", group: "On this site", keywords: "experience work timeline jobs", run: () => go(sectionHref("#career")) },
    { label: "About", tag: "Section", group: "On this site", keywords: "bio background", run: () => go(sectionHref("#about")) },
    { label: "Home", tag: "Section", group: "On this site", keywords: "top start hero", run: () => go(onIndex ? "#top" : homeBase) },
    { label: "About this site", tag: "Page", group: "On this site", keywords: "website evolution history design commits portfolio process", run: () => go(`${homeBase}about-site/`) },
    { label: "Toggle theme", tag: "Action", group: "Actions", keywords: "dark light mode appearance", run: toggleTheme },
    { label: "Copy email", tag: "Action", group: "Actions", keywords: "contact mail address", run: copyEmail },
    { label: "GitHub", tag: "External", group: "Elsewhere", keywords: "code source repos", run: () => go("https://github.com/miguel-salv", true) },
    { label: "LinkedIn", tag: "External", group: "Elsewhere", keywords: "connect network", run: () => go("https://www.linkedin.com/in/msalvacion/", true) },
  ];

  const SEARCH_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m16 16 3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  const chip = navTools.querySelector("[data-cmdk-trigger]");
  if (!chip) return;
  const modKey = chip.querySelector("[data-cmdk-mod]");
  if (modKey) modKey.textContent = isMac ? "\u2318" : "Ctrl";

  const overlay = document.createElement("div");
  overlay.className = "cmdk";
  overlay.hidden = true;
  overlay.innerHTML =
    '<div class="cmdk-scrim" data-cmdk-close></div>' +
    '<div class="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Search portfolio">' +
      '<span class="glass-frost" aria-hidden="true"></span>' +
      `<div class="cmdk-field"><span class="cmdk-field-icon">${SEARCH_ICON}</span>` +
        '<input class="cmdk-input" type="text" role="combobox" aria-label="Search portfolio" aria-expanded="true" aria-controls="cmdk-listbox" aria-autocomplete="list" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Search the portfolio\u2026" />' +
        '<button class="cmdk-close" type="button" aria-label="Close search" title="Close search (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>' +
      '</div>' +
      '<ul class="cmdk-listbox" id="cmdk-listbox" role="listbox" aria-label="Results"></ul>' +
      '<div class="cmdk-empty" hidden><p>No matches found.</p><p>Try a project name, skill, or section.</p><button class="cmdk-clear" type="button">Show all destinations<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></button></div>' +
      '<div class="cmdk-footer"><button class="cmdk-browse" type="button">All destinations<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></button><span>Search by project or skill</span></div>' +
      '<p class="sr-only" role="status" data-cmdk-status></p>' +
    '</div>';
  document.body.appendChild(overlay);

  const scrim = overlay.querySelector(".cmdk-scrim");
  const dialog = overlay.querySelector(".cmdk-dialog");
  const input = overlay.querySelector(".cmdk-input");
  const listbox = overlay.querySelector(".cmdk-listbox");
  const empty = overlay.querySelector(".cmdk-empty");
  const closeButton = overlay.querySelector(".cmdk-close");
  const clearButton = overlay.querySelector(".cmdk-clear");
  const resultStatus = overlay.querySelector("[data-cmdk-status]");
  const footer = overlay.querySelector(".cmdk-footer");
  const browseButton = overlay.querySelector(".cmdk-browse");

  let current = [];
  let activeIndex = 0;
  let lastFocus = null;
  let lockScrollY = 0;
  const backgroundState = new Map();
  let browseAll = false;

  function render(list) {
    current = list;
    input.setAttribute("aria-expanded", String(list.length > 0));
    resultStatus.textContent = list.length ? `${list.length} ${list.length === 1 ? "result" : "results"}` : "No matches found";
    listbox.replaceChildren();
    const grouped = !input.value.trim();
    footer.hidden = !grouped;
    browseButton.firstChild.textContent = browseAll ? "Suggested destinations" : "All destinations";
    if (!list.length) {
      empty.hidden = false;
      listbox.hidden = true;
      input.removeAttribute("aria-activedescendant");
      return;
    }
    empty.hidden = true;
    listbox.hidden = false;
    const frag = document.createDocumentFragment();
    let group = null;
    let groupList = null;
    list.forEach((cmd, i) => {
      if (grouped && cmd.group !== group) {
        group = cmd.group;
        const section = document.createElement("li");
        section.className = "cmdk-group";
        section.setAttribute("role", "group");
        section.setAttribute("aria-labelledby", `cmdk-group-${i}`);
        const heading = document.createElement("div");
        heading.className = "cmdk-group-label";
        heading.id = `cmdk-group-${i}`;
        heading.textContent = group;
        groupList = document.createElement("ul");
        groupList.setAttribute("role", "presentation");
        section.append(heading, groupList);
        frag.appendChild(section);
      }
      const li = document.createElement("li");
      li.className = "cmdk-option";
      li.id = `cmdk-opt-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.dataset.index = String(i);
      const label = document.createElement("span");
      label.className = "cmdk-option-label";
      label.textContent = cmd.label;
      const tag = document.createElement("span");
      tag.className = "cmdk-option-tag";
      tag.textContent = cmd.tag;
      li.append(label, tag);
      (grouped ? groupList : frag).appendChild(li);
    });
    listbox.appendChild(frag);
  }

  function setActive(idx) {
    if (!current.length) return;
    activeIndex = Math.max(0, Math.min(current.length - 1, idx));
    const opts = listbox.querySelectorAll(".cmdk-option");
    for (let i = 0; i < opts.length; i++) {
      const selected = i === activeIndex;
      opts[i].setAttribute("aria-selected", String(selected));
      opts[i].classList.toggle("is-active", selected);
    }
    input.setAttribute("aria-activedescendant", `cmdk-opt-${activeIndex}`);
    const active = opts[activeIndex];
    if (!active) return;
    const activeRect = active.getBoundingClientRect();
    const listRect = listbox.getBoundingClientRect();
    if (activeRect.top < listRect.top) listbox.scrollTop += activeRect.top - listRect.top;
    else if (activeRect.bottom > listRect.bottom) listbox.scrollTop += activeRect.bottom - listRect.bottom;
  }

  const isOpen = () => !overlay.hidden;
  let focusToken = 0;

  function rememberFocus() {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === document.body || overlay.contains(active)) {
      lastFocus = chip;
      return;
    }
    lastFocus = active;
  }

  function focusInput() {
    const token = ++focusToken;
    const tryFocus = () => {
      if (token !== focusToken || !isOpen() || overlay.classList.contains("is-closing")) return;
      if (document.activeElement === input) return;
      input.focus({ preventScroll: true });
    };
    tryFocus();
    queueMicrotask(tryFocus);
    requestAnimationFrame(() => {
      tryFocus();
      requestAnimationFrame(tryFocus);
    });
  }

  function releaseInputFocus() {
    focusToken += 1;
    if (document.activeElement === input) input.blur();
  }

  function pinHeaderForPalette() {
    const header = document.querySelector(".site-header");
    if (!header || document.querySelector(".cmdk-header-spacer")) return;
    const spacer = document.createElement("div");
    spacer.className = "cmdk-header-spacer";
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.height = `${Math.round(header.getBoundingClientRect().height)}px`;
    header.after(spacer);
  }

  function unpinHeaderForPalette() {
    document.querySelector(".cmdk-header-spacer")?.remove();
  }

  let closeResolve = null;
  let closeTimer = 0;
  let openedAt = 0;

  function cancelClosePalette() {
    if (!overlay.classList.contains("is-closing") && !closeTimer) return false;
    window.clearTimeout(closeTimer);
    closeTimer = 0;
    overlay.classList.remove("is-closing");
    closeResolve?.();
    closeResolve = null;
    return true;
  }

  function lockPageBehindPalette() {
    overlay.inert = false;
    Array.from(document.body.children).forEach((element) => {
      if (element === overlay) return;
      if (!backgroundState.has(element)) backgroundState.set(element, element.inert);
      element.inert = true;
    });
  }

  function releasePageBehindPalette() {
    backgroundState.forEach((inert, element) => { element.inert = inert; });
    backgroundState.clear();
    document.documentElement.classList.remove("cmdk-open");
    unpinHeaderForPalette();
    chip.setAttribute("aria-expanded", "false");
  }

  function restoreLastFocus() {
    const target = lastFocus instanceof HTMLElement ? lastFocus : chip;
    lastFocus = null;
    if (!target.isConnected || overlay.contains(target) || target.closest("[inert]") || !target.getClientRects().length) {
      (mobileNavQuery.matches ? navToggle : chip)?.focus({ preventScroll: true });
      return;
    }
    target.focus({ preventScroll: true });
  }

  function openPalette() {
    if (cancelClosePalette()) {
      openedAt = performance.now();
      chip.setAttribute("aria-expanded", "true");
      overlay.inert = false;
      focusInput();
      return;
    }
    if (isOpen()) return;
    lockScrollY = window.scrollY;
    rememberFocus();
    pinHeaderForPalette();
    document.documentElement.classList.add("cmdk-open");
    setMobileMenuState(false);
    overlay.hidden = false;
    overlay.inert = false;
    chip.setAttribute("aria-expanded", "true");
    input.value = "";
    browseAll = false;
    render(filterCommands(commands, ""));
    setActive(0);
    openedAt = performance.now();
    lockPageBehindPalette();
    focusInput();
  }

  function finishClosePalette() {
    closeTimer = 0;
    overlay.classList.add("is-closing");
    releaseInputFocus();
    overlay.hidden = true;
    overlay.classList.remove("is-closing");
    overlay.inert = false;
    releasePageBehindPalette();
    if (Math.round(window.scrollY) !== Math.round(lockScrollY)) {
      window.scrollTo(0, lockScrollY);
    }
    chip.setAttribute("aria-expanded", "false");
    restoreLastFocus();
    closeResolve?.();
    closeResolve = null;
  }

  function closePalette() {
    if (!isOpen()) return Promise.resolve();
    if (overlay.classList.contains("is-closing")) {
      return new Promise((resolve) => { closeResolve = resolve; });
    }
    const closed = new Promise((resolve) => { closeResolve = resolve; });
    if (prefersReducedMotion()) {
      finishClosePalette();
      return closed;
    }
    overlay.classList.add("is-closing");
    closeTimer = window.setTimeout(finishClosePalette, 150);
    return closed;
  }

  async function activate(cmd) {
    if (!cmd) return;
    await closePalette();
    if (!signal.aborted && !isOpen()) cmd.run();
  }

  const stopBackgroundScroll = (event) => {
    if (!isOpen()) return;
    if (event.target instanceof Element && listbox.contains(event.target)) return;
    event.preventDefault();
  };
  const holdLockedScroll = () => {
    if (!isOpen() || performance.now() - openedAt < 200) return;
    if (Math.round(window.scrollY) !== Math.round(lockScrollY)) {
      window.scrollTo(0, lockScrollY);
    }
  };
  document.addEventListener("wheel", stopBackgroundScroll, { passive: false, signal });
  document.addEventListener("touchmove", stopBackgroundScroll, { passive: false, signal });
  window.addEventListener("scroll", holdLockedScroll, { passive: true, signal });
  document.addEventListener("focusin", (event) => {
    if (!isOpen() || overlay.classList.contains("is-closing")) return;
    if (overlay.contains(event.target)) return;
    focusInput();
  }, { signal });

  chip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
  }, { signal });
  chip.addEventListener("click", () => {
    if (isOpen()) closePalette();
    else openPalette();
  }, { signal });
  scrim.addEventListener("click", () => {
    if (performance.now() - openedAt < 320) return;
    closePalette();
  }, { signal });
  dialog.addEventListener("click", (event) => {
    const li = event.target instanceof Element ? event.target.closest(".cmdk-option") : null;
    if (li) activate(current[Number(li.dataset.index)]);
  }, { signal });
  closeButton.addEventListener("click", () => closePalette(), { signal });
  clearButton.addEventListener("click", () => {
    input.value = "";
    browseAll = true;
    render(filterCommands(commands, "", browseAll));
    setActive(0);
    focusInput();
  }, { signal });
  browseButton.addEventListener("click", () => {
    browseAll = !browseAll;
    render(filterCommands(commands, "", browseAll));
    listbox.scrollTop = 0;
    setActive(0);
    focusInput();
  }, { signal });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [input, closeButton, ...(!empty.hidden ? [clearButton] : []), ...(!footer.hidden ? [browseButton] : [])];
    const position = controls.indexOf(document.activeElement);
    const next = (position + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
    event.preventDefault();
    controls[next].focus({ preventScroll: true });
  }, { signal });
  listbox.addEventListener("pointermove", (event) => {
    const li = event.target instanceof Element ? event.target.closest(".cmdk-option") : null;
    if (li) setActive(Number(li.dataset.index));
  }, { signal });
  listbox.addEventListener("pointerdown", (event) => {
    const li = event.target instanceof Element ? event.target.closest(".cmdk-option") : null;
    if (li) setActive(Number(li.dataset.index));
  }, { signal });

  input.addEventListener("input", () => {
    render(filterCommands(commands, input.value, browseAll));
    setActive(0);
  }, { signal });

  input.addEventListener("keydown", (event) => {
    // Enter belongs to an input method while a composed character is pending.
    if (event.isComposing || event.keyCode === 229) return;
    switch (event.key) {
      case "ArrowDown": event.preventDefault(); setActive(activeIndex + 1); break;
      case "ArrowUp": event.preventDefault(); setActive(activeIndex - 1); break;
      case "Home": event.preventDefault(); setActive(0); break;
      case "End": event.preventDefault(); setActive(current.length - 1); break;
      case "Enter": event.preventDefault(); activate(current[activeIndex]); break;
      default: break;
    }
  }, { signal });

  document.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (isOpen()) closePalette();
      else openPalette();
    } else if (event.key === "Escape" && isOpen()) {
      event.preventDefault();
      closePalette();
    }
  }, { signal });
  signal.addEventListener("abort", () => {
    window.clearTimeout(closeTimer);
    window.clearTimeout(copyStatusTimer);
    releaseInputFocus();
    releasePageBehindPalette();
    overlay.remove();
    copyStatus?.remove();
    closeResolve?.();
    closeResolve = null;
  });
}

document.addEventListener("astro:page-load", initCommandPalette);
document.addEventListener("astro:before-preparation", () => commandPaletteAbort?.abort());

function markImageDecoded(img) {
  img.classList.remove("is-decoding");
  img.classList.add("is-decoded");
}

function imageInViewport(img) {
  const rect = img.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

function revealDecodedImages() {
  document.querySelectorAll("img").forEach((img) => {
    if (img.closest("#project-flip-stage")) return;
    // These images already belong to an explicit hardware compositor. General
    // decode fades must not reveal an inactive surface or delay its handoff.
    if (img.closest("[data-matcher-model], .hero-matcher-handoff")) {
      img.classList.remove("is-decoding", "is-decoded");
      return;
    }
    if (img.classList.contains("is-decoded")) return;
    if ((img.complete && img.naturalWidth) || imageInViewport(img)) {
      markImageDecoded(img);
      return;
    }
    img.classList.add("is-decoding");
    const done = () => markImageDecoded(img);
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  });
}

revealDecodedImages();
document.addEventListener("astro:page-load", revealDecodedImages);

let revealObserver = null;

function sectionNeedsReveal(el) {
  return el.getBoundingClientRect().top >= window.innerHeight - 48;
}

function armPageReveals() {
  revealObserver?.disconnect();
  revealObserver = null;

  const nodes = document.querySelectorAll("[data-reveal]");
  if (!nodes.length) return;

  if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
    nodes.forEach((el) => {
      el.classList.remove("is-pending");
      el.classList.add("is-in");
    });
    return;
  }

  const pending = [];
  nodes.forEach((el) => {
    if (!sectionNeedsReveal(el)) {
      el.classList.remove("is-pending");
      el.classList.add("is-in");
      return;
    }
    el.classList.remove("is-in");
    el.classList.add("is-pending");
    pending.push(el);
  });

  if (!pending.length) return;

  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.remove("is-pending");
      entry.target.classList.add("is-in");
      revealObserver?.unobserve(entry.target);
    });
  }, { threshold: 0, rootMargin: "0px 0px -8% 0px" });

  pending.forEach((el) => revealObserver.observe(el));
}

function schedulePageReveals() {
  if (restoreInFlight || document.documentElement.classList.contains("hash-pending")) return;
  if (document.documentElement.classList.contains("project-flip-pending")) {
    window.setTimeout(schedulePageReveals, 120);
    return;
  }
  window.requestAnimationFrame(armPageReveals);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", schedulePageReveals, { once: true });
} else {
  schedulePageReveals();
}
document.addEventListener("astro:page-load", schedulePageReveals);
motionQuery.addEventListener("change", schedulePageReveals);
document.addEventListener("astro:before-preparation", () => {
  revealObserver?.disconnect();
  revealObserver = null;
});

/* ── Print: force lazy images to load ── */
window.addEventListener("beforeprint", () => {
  document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
    img.loading = "eager";
  });
});
