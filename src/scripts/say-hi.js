// The opening's idea, once more and quietly: "Say hi." arrives as two inks a
// little out of register and clicks into place, in one movement.
import { createRegister } from './ink-register.js';

const allowed = window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
let cleanup = () => {};
let mounted = null;

function init() {
  const title = document.querySelector('[data-say-hi]');
  if (title && title === mounted) return;
  cleanup();
  mounted = title;
  if (!title || !allowed.matches || typeof IntersectionObserver !== 'function') return;
  const register = createRegister();
  let frame = 0, last = 0, done = false;
  const place = () => {
    title.style.setProperty('--ink-x', register.at.x.toFixed(4));
    title.style.setProperty('--ink-r', register.at.r.toFixed(4));
  };
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame); watch.disconnect(); allowed.removeEventListener('change', finish);
    delete title.dataset.inks;
    ['--ink-x', '--ink-r'].forEach(key => title.style.removeProperty(key));
  };
  const step = now => {
    const matched = register.step(last ? Math.min(34, now - last) : 0);
    last = now;
    place();
    if (matched) finish(); else frame = requestAnimationFrame(step);
  };
  const watch = new IntersectionObserver(entries => {
    if (!entries.at(-1).isIntersecting) return;
    watch.disconnect();
    frame = requestAnimationFrame(step);
  }, { threshold: 1, rootMargin: '0px 0px -12% 0px' });
  // A held beat before they settle, as in the opening.
  register.set(1, -1, 320);
  title.dataset.inks = title.textContent;
  place();
  watch.observe(title);
  allowed.addEventListener('change', finish);
  cleanup = () => { cleanup = () => {}; mounted = null; finish(); };
}
init();
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:after-swap', () => { if (mounted && !mounted.isConnected) cleanup(); });
