// The car's lamps, slowed by scrolling. The studio light goes out, both lamps
// flash at normal speed, then scroll takes over the clock: the front lamp
// comes on and the rear follows 15.5 µs later, the widest gap we measured.
export const GAP_US = 15.5;
const FLASH_MS = 500;          // the bench lamps' normal rate, on for half of it
// Shares of the scene's scroll. The rear lamp gets as long as the wait for it,
// and the real reading, which has the most to read, gets the longest.
const OUT = .05, SLOW = .22, SETTLED = .49, SCOPE = .68, LIT = .965;
const FROM_US = -2.2, TO_US = 17;
// Faster than this the page is passing through, so the studio light stays on
// instead of blinking the whole screen black.
const PASSING = 4; // px per ms
// The least time each stretch gets on the way down, in ms. A fling plays the
// scene at this pace instead of jumping it, and comes to rest on the reading.
const LEAST = [[OUT, 150], [SLOW, 700], [SETTLED, 900], [SCOPE, 450], [LIT, 700]];
const SLACK = .04, REST = .82;
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ramp = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };

// Everything on screen for one scroll position. `since` is how long the studio
// light has been out, which only the normal-speed flashes use.
export function slowTime(progress, since = 0, still = false) {
  const p = clamp(progress);
  if (p <= OUT || p >= LIT) return { beat: 'studio', dark: false, front: 0, rear: 0, time: null };
  if (p < SLOW) {
    // A short dark pause first, so the cut to black reads before the flash.
    const phase = since - 380;
    const on = still || (phase >= 0 && phase % FLASH_MS < FLASH_MS / 2) ? 1 : 0;
    return { beat: 'together', dark: true, front: on, rear: on, time: null };
  }
  const time = FROM_US + (TO_US - FROM_US) * clamp((p - SLOW) / (SETTLED - SLOW));
  const front = ramp(-.3, .3, time), rear = ramp(GAP_US - .3, GAP_US + .3, time);
  const beat = p >= SCOPE ? 'scope' : time >= GAP_US ? 'later' : time >= 0 ? 'front' : 'slow';
  return { beat, dark: true, front, rear, time: clamp(time, 0, GAP_US) };
}

function played(from, ms) {
  let at = from, start = 0;
  for (const [end, length] of LEAST) {
    if (at < end) {
      const used = Math.min(ms, (end - at) / (end - start) * length);
      at += used / length * (end - start); ms -= used;
      if (ms <= 0) return at;
    }
    start = end;
  }
  return 1;
}
// Slower scrolling never meets the limit, and scrolling back is never held.
export function createScenePacer() {
  let edge = 0, last = null;
  return {
    // How far a scroll at `from` may go toward `to` right now, in scene shares.
    limit(from, to, now) {
      if (to <= from || to <= 0 || from >= LIT) { last = null; return to; }
      const start = Math.max(0, from), reach = start + SLACK;
      edge = last === null ? reach : Math.max(start, Math.min(reach, played(edge, now - last)));
      last = now;
      return Math.min(to, edge);
    },
    // Where a scroll asking for `to` should come to rest.
    goal: (from, to) => from < REST && to > REST ? REST : to,
  };
}

let cleanup = () => {};
function init() {
  cleanup();
  const run = document.querySelector('[data-lamp-run]');
  const journey = run?.closest('[data-journey]');
  if (!run || !journey) return;
  const abort = new AbortController(), { signal } = abort;
  const html = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pinned = matchMedia('(min-width: 1101px) and (min-height: 760px)');
  const stage = run.querySelector('.lamp-stage');
  const front = run.querySelector('[data-lamp="front"]'), rear = run.querySelector('[data-lamp="rear"]');
  const clock = run.querySelector('[data-lamp-clock]');
  const images = [...run.querySelectorAll('img')];
  let progress = 0, ready = false, dark = false, since = 0, raf = 0, near = false, loaded = false;
  let lastY = window.scrollY, lastMove = performance.now(), speed = 0;

  const wake = () => { if (!raf && !signal.aborted) raf = requestAnimationFrame(paint); };
  function load() {
    if (loaded) return;
    loaded = true;
    // The pinned stage lights the film itself and never shows the studio still.
    images.filter(image => !pinned.matches || !image.matches('.lamp-studio')).forEach(image => { image.loading = 'eager'; image.decode?.().catch(() => {}); });
  }
  function track(now) {
    const elapsed = now - lastMove;
    if (elapsed < 8) return;
    const moved = Math.abs(window.scrollY - lastY) / elapsed;
    speed = moved > speed ? moved : speed + (moved - speed) * Math.min(1, elapsed / 90);
    lastY = window.scrollY; lastMove = now;
  }
  function lights(out) {
    if (out === dark) return;
    dark = out;
    since = performance.now();
    if (out) html.dataset.lights = 'out'; else delete html.dataset.lights;
  }
  function paint(now) {
    raf = 0;
    const still = journey.dataset.motionPaused === 'true';
    let state = slowTime(progress, dark ? now - since : 0, still);
    // Let the car finish turning side-on before its light goes out.
    if (state.dark && !ready && progress < .16) state = slowTime(0);
    if (document.hidden) state = slowTime(0);
    track(now);
    const passing = state.dark && !dark && speed > PASSING;
    if (passing) state = slowTime(0);
    lights(state.dark);
    run.dataset.beat = state.beat;
    front.style.opacity = state.front.toFixed(3);
    rear.style.opacity = state.rear.toFixed(3);
    const text = state.time === null ? '' : state.time.toFixed(1);
    if (clock.textContent !== text) clock.textContent = text;
    if (passing || (state.beat === 'together' && !still)) wake();
  }
  function measure() {
    if (pinned.matches) return;
    const rect = run.getBoundingClientRect(), pin = parseFloat(getComputedStyle(stage).top) || 0;
    const travel = rect.height - stage.offsetHeight;
    const inside = rect.top <= pin + 1 && rect.bottom >= pin + stage.offsetHeight - 1;
    progress = inside && !window.__portfolioSectionNavigation ? clamp((pin - rect.top) / Math.max(1, travel)) : 0;
    ready = true;
    wake();
  }
  function mode() {
    if (reduced.matches) delete run.dataset.live; else run.dataset.live = '';
    progress = 0;
    lights(false);
    if (reduced.matches) {
      front.style.opacity = rear.style.opacity = '';
      clock.textContent = '';
      delete run.dataset.beat;
    } else { measure(); wake(); }
  }
  document.addEventListener('portfolio:slow-time', event => {
    if (!pinned.matches || reduced.matches) return;
    ({ progress, ready } = event.detail);
    if (event.detail.seated) load();
    wake();
  }, { signal });
  window.addEventListener('scroll', () => { if (near && !reduced.matches) measure(); }, { passive: true, signal });
  window.addEventListener('resize', () => { if (!reduced.matches) measure(); }, { passive: true, signal });
  document.addEventListener('visibilitychange', () => { if (!reduced.matches) wake(); }, { signal });
  reduced.addEventListener('change', mode, { signal });
  pinned.addEventListener('change', mode, { signal });
  const observer = new IntersectionObserver(entries => {
    near = entries.at(-1).isIntersecting;
    if (near) load();
    if (!reduced.matches) measure();
  }, { rootMargin: '150% 0px' });
  // Pinned, the run is hidden until its chapter arrives and the journey says so.
  observer.observe(run);
  mode();
  cleanup = () => {
    cleanup = () => {};
    abort.abort(); observer.disconnect(); cancelAnimationFrame(raf);
    delete html.dataset.lights;
  };
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:before-swap', () => cleanup());
}
