// Tune shows the machine printed as two ink plates, one per capacitor, so
// detuning visibly pulls it apart and the tuning loop puts it back together.
import { createPress, inkColors } from './ink-press.js';

const MATCH = { m1: 72, m2: 108 }, SLACK = 2.5, SPAN = 105;
// Degrees from the match to plate travel. Close enough counts as matched, as it
// does for the controller.
const off = (value, match) => {
  const by = value - match;
  return Math.max(-1, Math.min(1, Math.sign(by) * Math.max(0, Math.abs(by) - SLACK) / SPAN)) || 0;
};
export const platesAt = ({ m1, m2 }) => ({ x: off(m1, MATCH.m1), r: off(m2, MATCH.m2) });

let cleanup = () => {};
let mounted = null;
function mount(root) {
  const abort = new AbortController(), { signal } = abort;
  const box = root.querySelector('[data-matcher-ink]'), picture = box?.querySelector('img');
  if (!box || !picture) return () => {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const plain = matchMedia('(forced-colors: active)');
  let press = null, canvas = null, starting = false, frame = 0, last = 0, colors = null;
  let wanted = { x: 0, r: 0 };
  const at = { x: 0, r: 0 };
  const open = () => root.dataset.mode === 'tune';

  function draw(now) {
    frame = 0;
    if (!press || !open()) { last = 0; return; }
    const ease = reduced.matches || !last ? 1 : 1 - Math.exp(-Math.min(60, now - last) / 45);
    last = now;
    let moving = false;
    for (const key of ['x', 'r']) {
      const gap = wanted[key] - at[key];
      at[key] = Math.abs(gap) < .001 ? wanted[key] : at[key] + gap * ease;
      if (at[key] !== wanted[key]) moving = true;
    }
    const outer = canvas.getBoundingClientRect(), inner = picture.getBoundingClientRect();
    if (!inner.width) { last = 0; return; }
    press.draw({ width: outer.width, height: outer.height, scale: Math.min(devicePixelRatio || 1, 2),
      rect: { left: inner.left - outer.left, top: inner.top - outer.top, width: inner.width, height: inner.height },
      at, error: Math.min(1, Math.hypot(at.x, at.r)), compact: inner.width < 420, ...colors });
    box.dataset.ink = 'on';
    if (moving) wake(); else last = 0;
  }
  const wake = () => { if (!frame && !signal.aborted) { if (!last) last = performance.now() - 16; frame = requestAnimationFrame(draw); } };
  async function start() {
    if (press) { colors = inkColors(); wake(); return; }
    if (starting || plain.matches) return;
    starting = true;
    picture.loading = 'eager';
    try { await picture.decode(); } catch { starting = false; return; }
    if (signal.aborted) return;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    press = createPress(canvas);
    if (!press) return;
    canvas.addEventListener('webglcontextlost', () => { delete box.dataset.ink; press = null; canvas.remove(); }, { signal });
    press.load(picture);
    box.append(canvas);
    colors = inkColors();
    wake();
  }
  document.addEventListener('portfolio:matcher-state', event => { wanted = platesAt(event.detail); if (open()) wake(); }, { signal });
  window.addEventListener('resize', () => { if (open()) wake(); }, { passive: true, signal });
  const watch = new MutationObserver(() => { if (open()) start(); });
  watch.observe(root, { attributes: true, attributeFilter: ['data-mode'] });
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (open()) start();
  return () => { abort.abort(); watch.disconnect(); cancelAnimationFrame(frame); delete box.dataset.ink; canvas?.remove(); press?.destroy(); };
}
function init() {
  const root = document.querySelector('[data-matcher-exhibit]');
  if (root && root === mounted) return;
  cleanup();
  mounted = root;
  if (!root) return;
  const stop = mount(root);
  cleanup = () => { cleanup = () => {}; mounted = null; stop(); };
}
if (typeof document !== 'undefined') {
  init();
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:after-swap', () => { if (mounted && !mounted.isConnected) cleanup(); });
}
