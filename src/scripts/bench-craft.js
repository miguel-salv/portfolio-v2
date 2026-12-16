import { createDisclosure } from './bench-disclosure.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const phone = window.matchMedia('(max-width: 760px)');
let cleanup = () => {};
const clamp = (n) => Math.max(0, Math.min(1, n));
// Web Animations need literal values: the --ease-out curve and --dur-base.
const ease = 'cubic-bezier(.16, 1, .3, 1)';

function initBenchCraft() {
  cleanup();
  if (!document.querySelector('[data-workshop-hero]')) return;
  const controller = new AbortController();
  const { signal } = controller;
  const observers = [], disposers = [], animations = new Map();
  let frame = 0;
  const motionAllowed = () => !reduced.matches && !document.hidden;
  const animate = (node, frames, duration = 280) => {
    if (!node?.animate || !motionAllowed()) return;
    // Repeated input starts from the currently displayed pose.
    const current = getComputedStyle(node).transform;
    animations.get(node)?.cancel();
    const animation = node.animate([{ transform: current }, ...frames], { duration, easing: ease });
    animations.set(node, animation);
    animation.finished.then(() => { if (animations.get(node) === animation) animations.delete(node); }, () => {});
  };

  const sectionIntros = [...document.querySelectorAll('.workshop-section-intro, .projects-intro')];
  const builds = document.querySelector('.bay-builds');
  const photoGroup = document.querySelector('.projects-grid');
  const portrait = document.querySelector('.portrait-card');
  const close = document.querySelector('.bay-close');
  const aboutCopy = document.querySelector('.story-about-copy');
  const ruleRoots = [document.querySelector('.bay-career .section-head')].filter(Boolean);
  ruleRoots.forEach(node => node.classList.add('bench-rule'));
  // Observe parents that never move, so reverse scrolling cannot feed back into geometry.
  const spatialRoots = [...new Set([...sectionIntros, ...ruleRoots, builds, photoGroup, portrait, close, aboutCopy].filter(Boolean))];
  const visible = new Set(spatialRoots);
  // Each heading, line and action row settles from its own position, not its section's top.
  const risers = new Map([
    ...sectionIntros.map(root => [root, [[root.querySelector('h2'), '--bench-heading-y', 24], [root.querySelector('.workshop-builds-intro, :scope > p'), '--bench-copy-y', 12]]]),
    [close, [[close?.querySelector('h2'), '--bench-heading-y', 24], [close?.querySelector('.hiring-close h2 + p'), '--bench-copy-y', 12], [close?.querySelector('.hiring-close-actions'), '--bench-copy-y', 12]]],
    [aboutCopy, [[aboutCopy?.querySelector('h2'), '--bench-heading-y', 24], ...[...(aboutCopy?.querySelectorAll(':scope > p, :scope > .hero-contact, :scope > .site-story-link') || [])].map(node => [node, '--bench-copy-y', 12])]],
    ...ruleRoots.map(root => [root, [[root.querySelector('h2'), '--bench-heading-y', 24]]])
  ].map(([root, items]) => [root, items.filter(([node]) => node)]));
  // Layout offsets ignore translate, so reading them cannot feed back into the motion.
  const layoutTop = node => { let y = 0; for (; node; node = node.offsetParent) y += node.offsetTop || 0; return y; };
  const selections = [];
  // A heading or line rises and fades in together, so it reads as an entrance
  // rather than a drift. Opacity leads the rise: it is full by 2/3 of the way.
  const opacityKey = key => key.replace(/-y$/, '-o');
  const seat = (node, key, distance, settled) => {
    node.style.setProperty(key, `${((1 - settled) * distance).toFixed(2)}px`);
    node.style.setProperty(opacityKey(key), clamp(settled * 1.5).toFixed(3));
  };

  const addSelection = (root, selector) => {
    if (!root) return;
    const line = document.createElement('span');
    line.className = 'bench-selection';
    line.setAttribute('aria-hidden', 'true');
    root.append(line);
    root.classList.add('has-bench-selection');
    let last = '', placed = false;
    const update = (instant = false) => {
      const selected = root.querySelector(selector);
      if (!selected || root.hidden || !root.getBoundingClientRect().width) {
        line.classList.remove('is-placed'); last = ''; return;
      }
      const parent = root.getBoundingClientRect(), rect = selected.getBoundingClientRect();
      const inset = 0;
      const transform = `translateX(${(rect.left - parent.left + inset).toFixed(2)}px) scaleX(${Math.max(1, rect.width - inset * 2).toFixed(2)})`;
      if (transform === last) return;
      line.classList.toggle('is-traveling', placed && !instant && motionAllowed());
      line.style.transform = transform;
      line.classList.add('is-placed');
      placed = true; last = transform;
    };
    const observer = new MutationObserver(() => requestPaint());
    observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-current', 'aria-pressed', 'hidden'] });
    observers.push(observer);
    selections.push(update);
    disposers.push(() => { line.remove(); root.classList.remove('has-bench-selection'); });
  };

  const paint = (instant = false) => {
    frame = 0;
    if (signal.aborted || document.hidden) return;
    const height = window.innerHeight;
    const enabled = !reduced.matches && !phone.matches;
    document.body.classList.toggle('bench-scroll-ready', enabled);
    // All geometry reads precede style writes; no new permanent render loop.
    const measurements = spatialRoots.filter(root => visible.has(root)).map(root => {
      const rect = root.getBoundingClientRect(), base = layoutTop(root);
      return [root, rect, (risers.get(root) || []).map(([node, key, distance]) => [node, key, distance, rect.top + layoutTop(node) - base])];
    });
    // Rises finish when an element reaches 55% of the viewport, on a gentle curve, so they play where readers look.
    const rise = top => enabled ? 1 - Math.pow(1 - clamp((height * .95 - top) / (height * .4)), 2) : 1;
    for (const [root, rect, items] of measurements) {
      const entry = enabled ? clamp((height * .92 - rect.top) / (height * .46)) : 1;
      const seated = 1 - Math.pow(1 - entry, 3);
      if (ruleRoots.includes(root)) root.style.setProperty('--bench-rule', String(.16 + .84 * seated));
      if (sectionIntros.includes(root) || root === close) {
        const settled = rise(rect.top);
        seat(root, '--bench-heading-y', 24, settled);
        seat(root, '--bench-copy-y', 12, settled);
      }
      for (const [node, key, distance, top] of items) seat(node, key, distance, rise(top));
      if (root === builds) {
        // One reversible glint as the title settles, independent of scroll speed.
        const progress = enabled ? clamp((height - rect.top) / (height * .64)) : 1;
        const glint = Math.sin(Math.PI * clamp((progress - .46) / .42)) ** 2;
        root.style.setProperty('--bench-glint', glint.toFixed(3));
      }
      if (root === photoGroup) {
        const delayed = clamp((entry - .17) / .83);
        root.style.setProperty('--bench-photo-y', `${((1 - seated) * 22).toFixed(2)}px`);
        root.style.setProperty('--bench-keychain-y', `${(Math.pow(1 - delayed, 3) * 32).toFixed(2)}px`);
      }
      if (root === portrait) {
        const travel = enabled ? (clamp((height - rect.top) / (height + rect.height)) - .5) * 20 : 0;
        root.style.setProperty('--bench-portrait-y', `${travel.toFixed(2)}px`);
      }
    }
    selections.forEach(update => update(instant));
  };
  const requestPaint = () => {
    if (!frame && !document.hidden && !signal.aborted) frame = requestAnimationFrame(() => paint());
  };
  addSelection(document.querySelector('[data-matcher-modes]'), 'button[aria-pressed="true"]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target));
      requestPaint();
    }, { rootMargin: '100px 0px' });
    spatialRoots.forEach(root => observer.observe(root));
    observers.push(observer);
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => { selections.forEach(update => update(true)); requestPaint(); });
    [document.querySelector('[data-matcher-modes]'), ...spatialRoots].filter(Boolean).forEach(root => observer.observe(root));
    observers.push(observer);
  }
  window.addEventListener('scroll', requestPaint, { passive: true, signal });
  window.addEventListener('resize', requestPaint, { passive: true, signal });
  document.addEventListener('toggle', requestPaint, { capture: true, signal });

  document.querySelectorAll('.role-details').forEach(details => {
    disposers.push(createDisclosure(details, { reduced, signal, onLayout: requestPaint }));
  });
  document.querySelectorAll('.workshop-play-button, .instrument-btn, [data-matcher-part]').forEach(button => {
    button.addEventListener('click', () => animate(button.querySelector('svg') || button, [
      { transform: 'translateY(3px)' }, { transform: 'translateY(-1px)' }, { transform: 'none' }
    ]), { signal });
  });

  const status = document.querySelector('.instrument-status');
  if (status) {
    let matched = status.classList.contains('is-matched');
    const observer = new MutationObserver(() => {
      const next = status.classList.contains('is-matched');
      if (next !== matched) status.classList.toggle('bench-matched', next && motionAllowed());
      matched = next;
    });
    observer.observe(status, { attributes: true, attributeFilter: ['class'] });
    observers.push(observer);
    disposers.push(() => status.classList.remove('bench-matched'));
  }

  const halt = () => {
    animations.forEach(animation => animation.cancel()); animations.clear();
    if (frame) cancelAnimationFrame(frame); frame = 0;
    status?.classList.remove('bench-matched');
    selections.forEach(update => update(true));
    requestPaint();
  };
  reduced.addEventListener('change', halt, { signal });
  phone.addEventListener('change', requestPaint, { signal });
  document.addEventListener('visibilitychange', halt, { signal });
  paint(true);
  cleanup = () => {
    controller.abort();
    if (frame) cancelAnimationFrame(frame);
    animations.forEach(animation => animation.cancel());
    observers.forEach(observer => observer.disconnect());
    disposers.forEach(dispose => dispose());
    document.body.classList.remove('bench-scroll-ready');
    spatialRoots.forEach(root => {
      root.classList.remove('bench-rule');
      ['--bench-rule', '--bench-heading-y', '--bench-copy-y', '--bench-heading-o', '--bench-copy-o', '--bench-photo-y', '--bench-keychain-y', '--bench-glint', '--bench-portrait-y'].forEach(key => root.style.removeProperty(key));
    });
    risers.forEach(items => items.forEach(([node, key]) => { node.style.removeProperty(key); node.style.removeProperty(opacityKey(key)); }));
  };
}

document.addEventListener('astro:page-load', initBenchCraft);
document.addEventListener('astro:before-preparation', () => cleanup());
