// The homepage's section openings. Each incoming section owns a scroll track:
// its stage pins under the header while scroll plays the opening, then scrolls
// on as ordinary content. Section ids stay on the static tracks, so links and
// restored positions never read a pinned offset.
import { clamp, easeInOut, easeOut, lerp, overshoot, portraitOpening, span, starOpening, starPath, wallOpening } from './seam-geometry.js';

const spacious = window.matchMedia('(min-width: 901px) and (min-height: 640px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
const SETTLE_MS = 85;
const CLOSED = 'inset(50%)';
const BADGE = 64;
let cleanup = () => {};
let owner = null;

// Layout offsets ignore transforms, so the openings never measure themselves.
function boxIn(node, stage) {
  let x = 0, y = 0;
  for (let step = node; step && step !== stage; step = step.offsetParent) { x += step.offsetLeft; y += step.offsetTop; }
  return { x, y, width: node.offsetWidth, height: node.offsetHeight };
}

function starSeam(section) {
  const stage = section.querySelector('[data-seam-stage]');
  const art = section.querySelector('[data-seam-art]');
  const gold = art.querySelector('[data-star="gold"]'), pink = art.querySelector('[data-star="pink"]');
  const sparks = [...art.querySelectorAll('[data-star="spark"]')];
  return {
    section, stage,
    render(p, { width, height }) {
      const done = p >= 1;
      art.classList.toggle('is-drawn', p > 0 && !done);
      const star = starOpening(p, width, height);
      stage.style.clipPath = done ? 'none' : star.stage
        ? `path("${starPath(star.place.x, star.place.y, star.stage, star.turn)}")` : CLOSED;
      stage.style.setProperty('--seam-rise', star.rise.toFixed(4));
      stage.style.setProperty('--seam-star-scale', overshoot(star.seat).toFixed(3));
      stage.style.setProperty('--seam-star-turn', `${(-220 * (1 - easeOut(star.seat))).toFixed(1)}deg`);
      stage.style.setProperty('--bench-glint', (Math.sin(Math.PI * span(p, .88, 1)) ** 2).toFixed(3));
      if (done || p <= 0) return;
      gold.setAttribute('d', starPath(star.place.x, star.place.y, star.gold, star.turn));
      gold.setAttribute('stroke-width', Math.min(14, star.gold * .05).toFixed(2));
      pink.setAttribute('d', star.pink ? starPath(star.place.x, star.place.y, star.pink, star.turn) : '');
      sparks.forEach((node, i) => {
        const { x, y, radius } = star.sparks[i];
        node.setAttribute('d', radius > .5 ? starPath(x, y, radius, star.turn * .6) : '');
      });
    },
    clear() {
      art.classList.remove('is-drawn');
      stage.removeAttribute('style');
    }
  };
}

function portraitSeam(section, builds) {
  const stage = section.querySelector('[data-seam-stage]');
  const photo = stage.querySelector('.story-about-portrait');
  const title = stage.querySelector('[data-cinematic-about-heading]');
  const doors = builds?.querySelector('[data-seam-stage]');
  const image = photo.querySelector('img');
  const skills = stage.querySelector('.skill-groups');
  const lines = [...title.parentElement.children].filter(node => node !== title);
  let frame, heading, tops, rows, copyEnd, below, ready = false;
  return {
    section, stage,
    // Fetch and decode while the previous opening plays, not as the doors part.
    prepare() {
      if (ready || !image) return;
      ready = true;
      image.loading = 'eager';
      image.decode?.().catch(() => { ready = false; });
    },
    measure() {
      const box = boxIn(photo, stage), text = boxIn(title, stage);
      frame = { x: box.x, y: box.y, size: box.width };
      heading = { x: text.x, y: text.y, width: text.width, height: text.height, size: parseFloat(getComputedStyle(title).fontSize) };
      tops = lines.map(node => boxIn(node, stage).y);
      rows = lines.map(node => node.matches('p') ? parseFloat(getComputedStyle(node).lineHeight) || node.offsetHeight : node.offsetHeight);
      copyEnd = Math.max(...lines.map((node, i) => tops[i] + node.offsetHeight));
      below = boxIn(skills, stage).y;
    },
    render(p, { width }) {
      const { door, photo: at, title: text, slide, settle, sticker, line } = portraitOpening(p, width, frame, heading, copyEnd, below);
      stage.style.clipPath = p >= 1 ? 'none' : p <= 0 ? CLOSED : `inset(0 ${(width / 2 - door).toFixed(2)}px)`;
      // The two cards ride the edges of the opening.
      doors?.style.setProperty('--seam-door', `${door.toFixed(2)}px`);
      photo.style.transform = slide >= 1 ? '' : `translate(${at.x.toFixed(2)}px, ${at.y.toFixed(2)}px) scale(${at.scale.toFixed(5)})`;
      title.style.transform = settle >= 1 ? '' : `translate(${text.x.toFixed(2)}px, ${text.y.toFixed(2)}px) scale(${text.scale.toFixed(5)})`;
      const set = (name, value) => stage.style.setProperty(name, value);
      // The photo's edge uncovers the name; the slack leaves room for its tails.
      title.style.clipPath = text.hidden > 0 ? `inset(-20% -20% -20% ${text.hidden.toFixed(2)}px)` : '';
      set('--seam-sticker', clamp(sticker * 3).toFixed(3));
      set('--seam-sticker-scale', lerp(1.9, 1, overshoot(sticker)).toFixed(3));
      lines.forEach((node, i) => {
        // Whole lines only, so stopping mid-scroll never leaves sliced letters.
        const covered = settle >= 1 ? 0 : Math.ceil(Math.max(0, line - tops[i]) / rows[i] - .02) * rows[i];
        node.style.clipPath = covered > 0 ? `inset(${covered > node.offsetHeight - 2 ? '100%' : `${covered.toFixed(2)}px`} -12px 0)` : '';
      });
    },
    clear() {
      stage.removeAttribute('style');
      photo.style.removeProperty('transform');
      title.style.removeProperty('transform');
      title.style.removeProperty('clip-path');
      lines.forEach(node => node.style.removeProperty('clip-path'));
      doors?.style.removeProperty('--seam-door');
    }
  };
}

function wallSeam(section) {
  const stage = section.querySelector('[data-seam-stage]');
  const holds = [...stage.querySelectorAll('.climbing-hold')];
  return {
    section, stage,
    render(p) {
      const { drop, turns } = wallOpening(p, stage.offsetHeight);
      stage.style.transform = drop > 0 ? `translateY(${drop.toFixed(2)}px)` : '';
      holds.forEach((node, i) => node.style.setProperty('--hold-turn', `${turns[i].toFixed(2)}deg`));
    },
    clear() {
      [stage, ...holds].forEach(node => node.removeAttribute('style'));
    }
  };
}

function initSectionSeams() {
  const builds = document.querySelector('[data-seam="star"]');
  // Rebuilding live tracks would shorten the page above the reader.
  if (builds && builds === owner) return;
  cleanup();
  cleanup = () => {};
  owner = builds;
  const about = document.querySelector('[data-seam="portrait"]');
  const contact = document.querySelector('[data-seam="wall"]');
  const career = document.querySelector('[data-cinematic-career]');
  if (!builds || !about || !contact || !career) return;

  const root = document.documentElement;
  const controller = new AbortController();
  const { signal } = controller;
  const seams = [starSeam(builds), portraitSeam(about, builds), wallSeam(contact)];
  // Holds keep the outgoing section still while the next one opens over it.
  const holds = [[builds, seams[1]], [career, seams[2]]]
    .map(([section, next]) => ({ node: section.querySelector('[data-seam-hold]'), next }));
  const roles = [...career.querySelectorAll('.role')];
  let active = false, frame = 0, last = 0, size = null, observer = null, edge = 0;

  const header = () => parseFloat(getComputedStyle(root).getPropertyValue('--header-offset')) || 0;
  const startOf = seam => seam.section.getBoundingClientRect().top + window.scrollY - size.header;

  function measure() {
    size = { width: root.clientWidth, height: window.innerHeight - header(), header: header(), full: window.innerHeight };
    for (const { node } of holds) node.style.top = `${size.full - node.offsetHeight}px`;
    // About's stage fills the window to cover the Kirbys. Experience moves up over
    // whatever its content leaves empty, so the page reads on without a gap.
    const ground = seams[1].stage, last = ground.querySelector('.skill-groups');
    const end = boxIn(last, ground).y + last.offsetHeight + parseFloat(getComputedStyle(ground).paddingBottom);
    career.style.marginTop = `${-Math.round(Math.max(0, Math.min(ground.offsetHeight - end, size.full * .48)))}px`;
    // From just outside the window to the badge's own place.
    edge = roles.length ? roles[0].getBoundingClientRect().left + BADGE : 0;
    for (const seam of seams) {
      // CSS sets the length once, as the section's scroll margin.
      seam.lead = Math.max(1, size.header - parseFloat(getComputedStyle(seam.section).scrollMarginTop));
      seam.measure?.(size);
      seam.painted = null;
    }
  }

  // The badges roll in from the window's edge on true rolling contact. They stay
  // left of the text, which never waits for them.
  function paintRoles() {
    const top = career.getBoundingClientRect().top;
    const ground = 1 - easeInOut(clamp((size.full * .98 - top) / (size.full * .5)));
    // Both sections share one ground, so no edge shows between them.
    for (const node of [about, career]) node.style.setProperty('--seam-ground', `${(ground * 100).toFixed(1)}%`);
    if (top > size.full * 1.1 || career.getBoundingClientRect().bottom < 0) return;
    const places = roles.map(role => role.getBoundingClientRect());
    places.forEach((rect, i) => {
      const p = clamp((size.full * .98 - rect.top) / (size.full * .27));
      const roll = 1 - easeOut(p), distance = -roll * edge;
      const style = roles[i].style;
      style.setProperty('--role-roll', `${distance.toFixed(2)}px`);
      style.setProperty('--role-turn', `${(distance / (BADGE / 2)).toFixed(4)}rad`);
      style.setProperty('--role-rule', (1 - roll).toFixed(4));
    });
  }

  function paint(now, instant = false) {
    frame = 0;
    if (!active || document.hidden) return;
    if (!size) measure();
    const elapsed = Math.min(50, Math.max(1, now - (last || now - 16)));
    last = now;
    const places = seams.map(seam => (size.header - seam.section.getBoundingClientRect().top) / seam.lead);
    let moving = false;
    seams.forEach((seam, i) => {
      const target = clamp(places[i]), gap = target - (seam.shown ?? target);
      // Mouse-wheel steps glide. Once the stage has scrolled on, an opening
      // still catching up would ride it over the next section, so it arrives.
      const passed = Math.abs(places[i] - target) > .08;
      if (instant || passed || seam.shown === undefined || Math.abs(gap) < .0008) seam.shown = target;
      else {
        seam.shown += gap * (1 - Math.exp(-elapsed / SETTLE_MS));
        moving = true;
      }
      if (seam.painted === seam.shown) return;
      seam.render(seam.shown, size);
      seam.painted = seam.shown;
    });
    if (places[0] > -1) seams[1].prepare();
    paintRoles();
    if (moving) request();
    else last = 0;
  }
  function request() { if (!frame && active) frame = requestAnimationFrame(now => paint(now)); }
  function arrive() {
    if (!active) return;
    cancelAnimationFrame(frame); frame = 0;
    paint(performance.now(), true);
  }
  function remeasure() { size = null; arrive(); }

  // Keyboard focus never lands on something an opening is hiding.
  function reveal(event) {
    if (!active || !size || window.__portfolioSectionNavigation) return;
    const entering = seams.find(seam => seam.stage.contains(event.target));
    const progress = seam => (size.header - seam.section.getBoundingClientRect().top) / seam.lead;
    if (entering && progress(entering) < .999) {
      window.scrollTo({ top: Math.ceil(startOf(entering) + entering.lead), behavior: 'instant' });
      arrive();
      return;
    }
    const leaving = holds.find(({ node, next }) => node.contains(event.target) && progress(next) > .001);
    if (leaving) {
      window.scrollTo({ top: Math.floor(startOf(leaving.next)), behavior: 'instant' });
      arrive();
    }
  }

  function start() {
    if (active) return;
    active = true;
    document.body.classList.add('seams-ready');
    measure();
    observer = new ResizeObserver(remeasure);
    [...holds.map(({ node }) => node), ...seams.map(seam => seam.stage)].forEach(node => observer.observe(node));
    paint(performance.now(), true);
  }
  function stop() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frame); frame = 0;
    observer?.disconnect();
    document.body.classList.remove('seams-ready');
    seams.forEach(seam => { seam.clear(); seam.shown = undefined; });
    holds.forEach(({ node }) => node.style.removeProperty('top'));
    about.style.removeProperty('--seam-ground');
    ['margin-top', '--seam-ground'].forEach(key => career.style.removeProperty(key));
    roles.forEach(role => ['--role-roll', '--role-turn', '--role-rule'].forEach(key => role.style.removeProperty(key)));
  }
  const choose = () => spacious.matches ? start() : stop();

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
