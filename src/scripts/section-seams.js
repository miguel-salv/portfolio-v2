// The homepage's one section opening: the two Kirby cards slide apart and About
// is already there behind them. About owns a scroll track, and its stage pins
// under the header while scroll plays the opening, then scrolls on as ordinary
// content. Its id stays on the static track, so links and restored positions
// never read a pinned offset.
import { clamp, doorAt } from './seam-geometry.js';

const spacious = window.matchMedia('(min-width: 901px) and (min-height: 640px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
const SETTLE_MS = 85;
let cleanup = () => {};
let owner = null;

function initSectionSeams() {
  const builds = document.querySelector('[data-seam-doors]');
  // Rebuilding a live track would shorten the page above the reader.
  if (builds && builds === owner) return;
  cleanup();
  cleanup = () => {};
  owner = builds;
  const about = document.querySelector('[data-seam="portrait"]');
  const career = document.querySelector('#career');
  const hold = builds?.querySelector('[data-seam-hold]');
  const stage = about?.querySelector('[data-seam-stage]');
  if (!hold || !stage || !career) return;

  const root = document.documentElement;
  const controller = new AbortController();
  const { signal } = controller;
  const portrait = stage.querySelector('.story-about-portrait img');
  const last = stage.querySelector('.skill-groups');
  let active = false, frame = 0, before = 0, size = null, observer = null, shown, painted = null, ready = false;

  const header = () => parseFloat(getComputedStyle(root).getPropertyValue('--header-offset')) || 0;
  const start = () => about.getBoundingClientRect().top + window.scrollY - size.header;
  const progress = () => (size.header - about.getBoundingClientRect().top) / size.lead;

  function measure() {
    size = { width: root.clientWidth, header: header() };
    // CSS sets the length once, as the section's scroll margin.
    size.lead = Math.max(1, size.header - parseFloat(getComputedStyle(about).scrollMarginTop));
    // The cards stay still while About opens over them.
    hold.style.top = `${window.innerHeight - hold.offsetHeight}px`;
    // About's stage fills the window to cover the Kirbys. Experience moves up over
    // whatever its content leaves empty, so the page reads on without a gap.
    let end = last.offsetHeight + parseFloat(getComputedStyle(stage).paddingBottom);
    for (let node = last; node && node !== stage; node = node.offsetParent) end += node.offsetTop;
    career.style.marginTop = `${-Math.round(Math.max(0, Math.min(stage.offsetHeight - end, window.innerHeight * .48)))}px`;
    painted = null;
  }
  function render(p) {
    const door = doorAt(p, size.width);
    stage.style.clipPath = p >= 1 ? 'none' : p <= 0 ? 'inset(50%)' : `inset(0 ${(size.width / 2 - door).toFixed(2)}px)`;
    // The two cards ride the edges of the opening.
    hold.style.setProperty('--seam-door', `${door.toFixed(2)}px`);
  }
  function paint(now, instant = false) {
    frame = 0;
    if (!active || document.hidden) return;
    if (!size) measure();
    const elapsed = Math.min(50, Math.max(1, now - (before || now - 16)));
    before = now;
    const place = progress(), target = clamp(place), gap = target - (shown ?? target);
    // Mouse-wheel steps glide. Once the stage has scrolled on, an opening still
    // catching up would ride it over the next section, so it arrives.
    const settled = instant || shown === undefined || Math.abs(place - target) > .08 || Math.abs(gap) < .0008;
    shown = settled ? target : shown + gap * (1 - Math.exp(-elapsed / SETTLE_MS));
    if (painted !== shown) { render(shown); painted = shown; }
    // Fetch and decode while the Kirbys are being read, not as the doors part.
    if (!ready && portrait && place > -1.5) {
      ready = true;
      portrait.loading = 'eager';
      portrait.decode?.().catch(() => { ready = false; });
    }
    if (settled) before = 0; else request();
  }
  function request() { if (!frame && active) frame = requestAnimationFrame(now => paint(now)); }
  function arrive() {
    if (!active) return;
    cancelAnimationFrame(frame); frame = 0;
    paint(performance.now(), true);
  }
  function remeasure() { size = null; arrive(); }

  // Keyboard focus never lands on something the opening is hiding.
  function reveal(event) {
    if (!active || !size || window.__portfolioSectionNavigation) return;
    const p = progress();
    if (stage.contains(event.target) && p < .999) window.scrollTo({ top: Math.ceil(start() + size.lead), behavior: 'instant' });
    else if (hold.contains(event.target) && p > .001) window.scrollTo({ top: Math.floor(start()), behavior: 'instant' });
    else return;
    arrive();
  }

  function begin() {
    if (active) return;
    active = true;
    document.body.classList.add('seams-ready');
    measure();
    observer = new ResizeObserver(remeasure);
    [hold, stage].forEach(node => observer.observe(node));
    paint(performance.now(), true);
  }
  function stop() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frame); frame = 0;
    observer?.disconnect();
    document.body.classList.remove('seams-ready');
    [hold, stage].forEach(node => node.removeAttribute('style'));
    career.style.removeProperty('margin-top');
    shown = undefined; painted = null;
  }
  const choose = () => spacious.matches ? begin() : stop();

  window.addEventListener('scroll', request, { passive: true, signal });
  window.addEventListener('resize', remeasure, { passive: true, signal });
  window.addEventListener('beforeprint', stop, { signal });
  window.addEventListener('afterprint', choose, { signal });
  document.addEventListener('focusin', reveal, { signal });
  document.addEventListener('visibilitychange', arrive, { signal });
  document.addEventListener('portfolio:section-navigation-settle', arrive, { signal });
  document.addEventListener('portfolio:scroll-restored', arrive, { signal });
  document.fonts?.ready.then(() => { if (!signal.aborted) remeasure(); });
  spacious.addEventListener('change', choose, { signal });
  choose();
  cleanup = () => { stop(); controller.abort(); };
}

initSectionSeams();
document.addEventListener('astro:page-load', initSectionSeams);
// The outgoing page keeps its pose while its photo flies to the next one, so
// cleanup waits for the swap. This also precedes the restored scroll position.
document.addEventListener('astro:after-swap', initSectionSeams);
