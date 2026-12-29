// The car's lamps, slowed down. A button cuts the studio light. The car
// stays where it was, lit only by its own lamps. Both lamps
// flash at normal speed, then time slows until the front lamp is on alone and
// the rear follows 15.5 µs later, the widest gap we measured. It comes to rest
// on the real reading. Scrolling past the car never starts any of it.
export const GAP_US = 15.5;
const FLASH_MS = 500;          // the bench lamps' normal rate, on for half of it
// When each part starts, in ms. A short dark pause first, so the cut to black
// reads before the first flash.
const FLASHES = 400, SLOW = FLASHES + 5 * FLASH_MS, SCOPE = SLOW + 6800;
const FROM_US = -2.2, US_PER_MS = 5.4 / 1000;
const REAR_AT = SLOW + (GAP_US - FROM_US) / US_PER_MS;
const PARTS = [0, SLOW - FROM_US / US_PER_MS, REAR_AT, SCOPE]; // one per caption
// Film frames rendered with the light out, from render_drive_by_wire_lamps.py.
export const POSES = [1, 12, 22, 32, 42, 52, 62, 74, 84, 92, 97, 101, 105, 110, 118];
const FILM_FPS = 24;
const AWAY = 48;               // px of scrolling that puts the light back on
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ramp = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };

// Everything on screen a given time after the light goes out.
export function slowTime(ms) {
  if (ms < SLOW) {
    const phase = ms - FLASHES, on = phase >= 0 && phase % FLASH_MS < FLASH_MS / 2 ? 1 : 0;
    return { beat: 'together', front: on, rear: on, time: null };
  }
  const time = FROM_US + (ms - SLOW) * US_PER_MS;
  const front = ramp(-.3, .3, time), rear = ramp(GAP_US - .3, GAP_US + .3, time);
  const beat = ms >= SCOPE ? 'scope' : time >= GAP_US ? 'later' : time >= 0 ? 'front' : 'slow';
  return { beat, front, rear, time: clamp(time, 0, GAP_US) };
}

// How far each caption's stretch has played, 0 to 1. The last is the reading.
export const played = ms => PARTS.map((start, i) => i === PARTS.length - 1 ? Number(ms >= start) : clamp((ms - start) / (PARTS[i + 1] - start)));

// The rendered pose closest to where the film is.
export function nearestPose(seconds) {
  const frame = Math.floor(seconds * FILM_FPS + .01) + 1;
  return POSES.reduce((best, pose) => Math.abs(pose - frame) < Math.abs(best - frame) ? pose : best);
}

let cleanup = () => {};
function init() {
  cleanup();
  const run = document.querySelector('[data-lamp-run]');
  const play = document.querySelector('[data-lamp-play]');
  if (!run || !play) return;
  const abort = new AbortController(), { signal } = abort;
  const html = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const beside = matchMedia('(min-width: 1101px)');
  const figure = document.querySelector('#project-drive-by-wire .project-journey-still');
  const front = run.querySelector('[data-lamp="front"]'), rear = run.querySelector('[data-lamp="rear"]');
  const clock = run.querySelector('[data-lamp-clock]');
  const close = run.querySelector('[data-lamp-close]'), toggle = run.querySelector('[data-lamp-toggle]');
  const toggleText = toggle.querySelector('span'), parts = [...run.querySelectorAll('.lamp-progress i')];
  const car = [...run.querySelectorAll('.lamp-plane img')], reading = run.querySelector('.lamp-scope img');
  let open = false, waiting = false, paused = false, asked = 0, elapsed = 0, last = 0, raf = 0, startY = 0, loading = null, shown = 0, settle = 0;
  const video = figure?.querySelector('[data-project-film]');

  const film = () => video?.dataset.ready && !video.dataset.failed ? video : null;
  // The car's own film says which picture matches; its poster is the first frame.
  // The reading has the whole scene to arrive in, so only the car is waited for.
  function load() {
    reading.loading = 'eager';
    const showing = film(), pose = showing ? nearestPose(showing.currentTime) : POSES[0];
    if (pose !== shown) {
      shown = pose; loading = null;
      for (const image of car) image.src = image.src.replace(/-\d{3}-(\w+\.webp)/, `-${String(pose).padStart(3, '0')}-$1`);
    }
    return loading ??= Promise.all(car.map(image => { image.loading = 'eager'; return image.decode(); })).catch(() => { loading = null; });
  }
  function paint(now) {
    raf = 0;
    // A long frame, or time spent in another tab, pauses the scene.
    elapsed += last ? Math.min(50, now - last) : 0;
    last = now;
    const state = slowTime(elapsed);
    played(elapsed).forEach((share, i) => { parts[i].style.scale = `${share.toFixed(4)} 1`; });
    run.dataset.beat = state.beat;
    front.style.opacity = state.front.toFixed(3);
    rear.style.opacity = state.rear.toFixed(3);
    const text = state.time === null ? '' : state.time.toFixed(1);
    if (clock.textContent !== text) clock.textContent = text;
    if (state.beat === 'scope') label('Play again', 'again');
    else if (!paused) raf = requestAnimationFrame(paint);
  }
  function label(text, icon) {
    toggleText.textContent = text; toggle.dataset.icon = icon;
  }
  function start() {
    cancelAnimationFrame(raf);
    elapsed = 0; last = 0; paused = false;
    label('Pause', 'pause');
    paint(performance.now());
  }
  // With the whole car on screen, its light goes out and it stays where it is.
  function keepPlace() {
    const box = figure?.getBoundingClientRect(), top = run.querySelector('.lamp-stage').offsetTop || 57;
    const whole = Boolean(box) && beside.matches && box.top >= top - 24 && box.bottom <= innerHeight + 24;
    run.toggleAttribute('data-in-place', whole);
    if (whole) for (const side of ['left', 'top', 'width', 'height']) run.style.setProperty(`--car-${side}`, `${box[side]}px`);
  }
  async function lightsOut() {
    if (waiting || open) return;
    waiting = true;
    startY = window.scrollY;
    const request = ++asked;
    play.setAttribute('aria-busy', 'true');
    // On a slow connection, go ahead with whatever has arrived.
    await Promise.race([load(), new Promise(done => setTimeout(done, 1500))]);
    if (signal.aborted || request !== asked) return;
    play.removeAttribute('aria-busy');
    waiting = false;
    open = true;
    keepPlace();
    run.dataset.open = '';
    html.dataset.lights = 'out';
    start();
    close.focus({ preventScroll: true });
  }
  function lightsOn(refocus = false) {
    if (!open && !waiting) return;
    asked++;
    open = waiting = false;
    play.removeAttribute('aria-busy');
    cancelAnimationFrame(raf); raf = 0;
    delete run.dataset.open; delete run.dataset.beat; delete html.dataset.lights;
    if (refocus) play.focus({ preventScroll: true });
  }
  function mode() {
    lightsOn();
    play.hidden = reduced.matches;
    front.style.opacity = rear.style.opacity = '';
    if (reduced.matches) delete run.dataset.live; else run.dataset.live = '';
  }
  play.addEventListener('click', lightsOut, { signal });
  for (const type of ['pointerenter', 'focus']) play.addEventListener(type, load, { signal });
  close.addEventListener('click', () => lightsOn(true), { signal });
  toggle.addEventListener('click', () => {
    if (toggle.dataset.icon === 'again') { start(); return; }
    paused = !paused;
    label(paused ? 'Play' : 'Pause', paused ? 'play' : 'pause');
    cancelAnimationFrame(raf); last = 0;
    if (!paused) raf = requestAnimationFrame(paint);
  }, { signal });
  document.addEventListener('keydown', event => { if ((open || waiting) && event.key === 'Escape') lightsOn(true); }, { signal });
  // Moving on, by scroll, by Tab or by a link, puts the light back on.
  // Once scrolling and the car's film have both stopped, fetch the picture for
  // that pose, so the press has nothing to wait for.
  function ahead(before) {
    if (open || waiting || reduced.matches) return;
    const { top, bottom, height } = play.getBoundingClientRect();
    if (!height || bottom <= 0 || top >= innerHeight) return;
    const now = film()?.currentTime;
    if (now === before) load(); else settle = setTimeout(ahead, 300, now);
  }
  window.addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(ahead, 300, -1); }, { passive: true, signal });
  window.addEventListener('scroll', () => { if ((open || waiting) && Math.abs(window.scrollY - startY) > AWAY) lightsOn(); }, { passive: true, signal });
  run.addEventListener('focusout', event => { if (event.relatedTarget && !run.contains(event.relatedTarget)) lightsOn(); }, { signal });
  reduced.addEventListener('change', mode, { signal });
  beside.addEventListener('change', () => lightsOn(), { signal });
  const observer = new IntersectionObserver(entries => {
    if (!entries.at(-1).isIntersecting || reduced.matches) return;
    observer.disconnect(); load();
  }, { rootMargin: '50% 0px' });
  observer.observe(play);
  mode();
  cleanup = () => { cleanup = () => {}; lightsOn(); clearTimeout(settle); abort.abort(); observer.disconnect(); };
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:before-swap', () => cleanup());
}
