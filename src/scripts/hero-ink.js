// The opening machine as two ink plates (ink-press.js). It appears because the
// plates agree.
import { contained, createPress, inkColors } from './ink-press.js';
import { createRegister } from './ink-register.js';

const phone = matchMedia('(max-width: 760px)');
const allowed = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
const FADE = 150, START = .3, HOLD = 120;
let cleanup = () => {};
let mounted = null;

function mount(hero) {
  const controller = new AbortController();
  const { signal } = controller;
  const root = document.documentElement;
  const model = document.querySelector('#project-matcher [data-matcher-model]');
  const exhibit = document.querySelector('[data-matcher-exhibit]');
  const still = hero.querySelector('.workshop-scene img');
  const canvas = document.createElement('canvas');
  canvas.className = 'hero-ink'; canvas.setAttribute('aria-hidden', 'true'); canvas.hidden = true;
  const press = createPress(canvas);
  const register = createRegister();
  let frame = 0, previous = 0, running = false, ready = false, loaded = '', held = null, colors, fade = null;

  const host = () => phone.matches ? model : hero;
  // On desktop scrolling carries the machine on a fixed layer, out of the hero.
  // The canvas joins it there, so the hero's edge cannot cut the plates off.
  function place() {
    const parent = !phone.matches && document.querySelector('.hero-matcher-handoff') ? document.body : host();
    if (canvas.parentNode !== parent) parent.append(canvas);
  }
  const release = () => { delete hero.dataset.ink; root.style.removeProperty('--ink-shadow'); };
  if (!press || !still || !model) { release(); return () => {}; }

  // The pose the visible machine has right now, relative to the canvas.
  function pose(frameBox) {
    let rect;
    if (phone.matches) {
      const fit = contained(frameBox, 1), grow = (parseFloat(getComputedStyle(model).getPropertyValue('--machine-scale')) || 1) - 1;
      rect = { left: fit.left - fit.width * grow / 2, top: fit.top - fit.height * grow / 2, width: fit.width * (1 + grow), height: fit.height * (1 + grow) };
    }
    else {
      const carried = document.querySelector('.hero-matcher-handoff:not([hidden])');
      rect = carried ? carried.getBoundingClientRect() : contained(still.getBoundingClientRect(), 4 / 3);
    }
    return { left: rect.left - frameBox.left, top: rect.top - frameBox.top, width: rect.width, height: rect.height };
  }
  const seated = () => allowed.matches && ready && !document.hidden && (phone.matches
    ? exhibit?.dataset.mode === 'machine' && model.closest('#project-matcher') && !Number(model.querySelector('[data-film-frame]')?.dataset.filmFrame || 0)
    : window.scrollY <= 3);
  const readColors = () => { colors = inkColors(root); };
  function draw() {
    place();
    const box = canvas.getBoundingClientRect();
    press.draw({ width: box.width, height: box.height, scale: Math.min(devicePixelRatio || 1, 2), rect: pose(box),
      at: register.at, error: register.error, compact: phone.matches, ...colors });
    root.style.setProperty('--ink-shadow', Math.max(0, 1 - register.error * 3).toFixed(3));
  }
  function finish() {
    running = false; previous = 0;
    // The machine underneath has the same pixels, so the canvas can leave quietly.
    release();
    document.querySelectorAll('.workshop-screen-preview').forEach(screen =>
      screen.animate?.([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: .7, offset: .45 }, { opacity: .35, offset: .6 }, { opacity: 1 }], { duration: 340 }));
    // Once the page moves, a fading copy would slide off the machine it matches.
    fade = window.scrollY <= 3 && canvas.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: FADE }) || null;
    if (fade) fade.onfinish = () => { canvas.hidden = true; fade = null; };
    else canvas.hidden = true;
  }
  function tick(now) {
    frame = 0;
    // A long frame while the page loads slows the merge down instead of skipping it.
    const elapsed = previous ? Math.min(34, now - previous) : 0;
    previous = now;
    if (!allowed.matches) register.set(0, 0);
    const matched = register.step(elapsed);
    draw();
    if (matched) finish(); else frame = requestAnimationFrame(tick);
  }
  function run() {
    if (running) return;
    running = true;
    fade?.cancel(); fade = null;
    readColors();
    canvas.hidden = false;
    draw();
    hero.dataset.ink = 'on';
    frame = requestAnimationFrame(tick);
  }
  async function load() {
    const source = phone.matches ? '/assets/matcher/film/portrait-machine.webp' : '/assets/matcher/film/landscape-machine.webp';
    if (loaded === source) return true;
    ready = false;
    const image = new Image();
    image.src = source;
    await image.decode();
    if (signal.aborted) return false;
    press.load(image); loaded = source; ready = true;
    return true;
  }

  const inside = event => {
    if (!event.target.closest || !host().contains(event.target)) return null;
    const box = host().getBoundingClientRect(), rect = pose(box);
    const u = (event.clientX - box.left - rect.left) / rect.width, v = (event.clientY - box.top - rect.top) / rect.height;
    return u > .1 && u < .99 && v > .04 && v < .9 ? rect : null;
  };
  let lastPoint = null;
  document.addEventListener('pointermove', event => {
    const from = lastPoint; lastPoint = { x: event.clientX, y: event.clientY, id: event.pointerId };
    if (held && held.id !== event.pointerId) return;
    const rect = held?.rect || (event.pointerType === 'touch' ? null : inside(event));
    hero.toggleAttribute('data-ink-over', Boolean(rect) && seated());
    // Only a deliberate press and drag parts the plates. Moving the mouse never does.
    if (!held || !from || from.id !== event.pointerId || hero.dataset.ink === 'wait' || !seated()) return;
    register.push((event.clientX - from.x) / rect.width * 4, (event.clientY - from.y) / rect.height * 3, 1, 1e9);
    if (!register.matched) run();
  }, { signal, passive: true });
  document.addEventListener('pointerdown', event => {
    if (event.button || !seated() || event.target.closest?.('a, button')) return;
    const rect = inside(event);
    if (!rect) return;
    if (event.pointerType === 'mouse') event.preventDefault();
    held = { id: event.pointerId, rect };
    lastPoint = { x: event.clientX, y: event.clientY, id: event.pointerId };
    hero.toggleAttribute('data-ink-held', true);
  }, { signal });
  const letGo = () => {
    if (!held) return;
    held = null; hero.removeAttribute('data-ink-held');
    if (!register.matched) register.push(0, 0, 1, 60);
  };
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, letGo, { signal });
  window.addEventListener('blur', letGo, { signal });
  window.addEventListener('scroll', () => {
    if (window.scrollY <= 3) return;
    letGo(); hero.removeAttribute('data-ink-over');
    if (running) register.rush();
    else if (fade) { fade.cancel(); fade = null; canvas.hidden = true; }
  }, { signal, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) register.set(0, 0); }, { signal });
  canvas.addEventListener('webglcontextlost', () => { cleanup(); }, { signal });
  phone.addEventListener('change', () => { register.set(0, 0); canvas.hidden = true; load().catch(() => {}); }, { signal });
  // Changing the theme changes the ink, so the plates slip once and settle again.
  const theme = new MutationObserver(() => {
    if (running) { readColors(); return; }
    if (seated()) { register.set(.34, -.3, 40); run(); }
  });
  theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  const entering = hero.dataset.ink === 'wait';
  load().then(ok => {
    if (!ok) return;
    if (entering && hero.dataset.ink === 'wait' && seated()) {
      // Close enough that the machine is recognizable from the first frame.
      register.set(START, -START, HOLD); run();
      canvas.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    } else if (!running) release();
  }).catch(release);

  return () => {
    controller.abort(); theme.disconnect(); cancelAnimationFrame(frame); release();
    hero.removeAttribute('data-ink-over'); hero.removeAttribute('data-ink-held');
    canvas.remove(); press.destroy();
  };
}

function init() {
  const hero = document.querySelector('[data-workshop-hero]');
  if (hero && hero === mounted) return;
  cleanup();
  mounted = hero;
  if (!hero) return;
  const stop = mount(hero);
  cleanup = () => { cleanup = () => {}; stop(); };
}
// The module runs before the page's images finish, so the plates can start early.
init();
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:after-swap', () => { if (mounted && !mounted.isConnected) { cleanup(); mounted = null; } });
