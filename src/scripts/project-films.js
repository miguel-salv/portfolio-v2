import { transparentFilmExtension } from './film-format.js';

// Each project's film plays once, on its own clock, when the reader gets to it,
// and again if they click it.
// Scrolling never moves a film and a film never holds the page.
const RATE = 1.5, FPS = 30;
const LAST_ROBOT_FRAME = 62; // the gripper has closed (render_story_world.py)
const ARRIVE = '-60% 0px -40% 0px'; // a line just below the middle of the window
let cleanup = () => {};

export const filmSource = (id, extension, phone) =>
  `/assets/stories/moments/catalogue/${id}${id === 'robot' ? (phone ? '-portrait' : '-landscape') : ''}${extension}`;

function setup(video, { signal, extension, reduced, compact, held }) {
  const id = video.dataset.projectFilm, figure = video.parentElement;
  // Where the models share one place, the section says when the reader has arrived.
  const place = held.matches ? figure.closest('.project-journey-chapter') : figure;
  const again = figure.querySelector?.('[data-film-replay]');
  let started = false, reading = false, replaying = false, frame = 0;
  const allowed = () => !reduced.matches && !navigator.connection?.saveData;
  // The small robot in the header picks up its bottle when this one does.
  const tell = number => { if (id === 'robot' && !replaying) document.dispatchEvent(new CustomEvent('portfolio:robot-frame', { detail: { frame: number } })); };
  const watch = () => {
    if (id !== 'robot' || frame || !video.requestVideoFrameCallback) return;
    frame = video.requestVideoFrameCallback((now, { mediaTime }) => { frame = 0; tell(Math.round(mediaTime * FPS) + 1); if (!video.ended) watch(); });
  };
  function load() {
    if (video.src || !allowed()) return;
    video.src = filmSource(id, extension, compact.matches);
    video.preload = 'auto';
    video.load();
  }
  function play() {
    if (!reading || document.hidden || video.ended || video.dataset.failed || !allowed()) return;
    load();
    started = true;
    video.playbackRate = RATE;
    watch();
    // A refused or interrupted play leaves the still in place.
    video.play().catch(() => {});
  }
  video.addEventListener('loadeddata', () => { video.dataset.ready = '1'; }, { signal });
  video.addEventListener('playing', () => figure.classList.add('has-film'), { signal });
  video.addEventListener('ended', () => { tell(LAST_ROBOT_FRAME); if (again) again.hidden = !allowed(); }, { signal });
  // Once it has finished, a click on the model plays it again. The header robot sits this one out.
  again?.addEventListener('click', () => {
    if (!allowed()) return;
    replaying = reading = true;
    video.currentTime = 0;
    play();
  }, { signal });
  video.addEventListener('error', () => { video.dataset.failed = '1'; figure.classList.remove('has-film'); }, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); else play(); }, { signal });
  reduced.addEventListener('change', () => { if (reduced.matches) { if (again) again.hidden = true; video.pause(); figure.classList.remove('has-film'); } else if (started) { figure.classList.add('has-film'); play(); } }, { signal });

  const near = new IntersectionObserver(entries => { if (entries.at(-1).isIntersecting) { load(); near.disconnect(); } }, { rootMargin: '60% 0px' });
  // Start once the picture reaches the middle of the window.
  const middle = new IntersectionObserver(entries => { if (entries.at(-1).isIntersecting) { reading = true; play(); } }, { rootMargin: held.matches ? ARRIVE : '-35% 0px' });
  const seen = new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    if (entry.isIntersecting) { if (started) { reading = true; play(); } return; }
    reading = false;
    video.pause();
    if (entry.boundingClientRect.bottom <= 0) tell(LAST_ROBOT_FRAME); // scrolled past it
  });
  for (const observer of [near, middle, seen]) {
    observer.observe(place);
    signal.addEventListener('abort', () => observer.disconnect());
  }
  signal.addEventListener('abort', () => { if (frame) video.cancelVideoFrameCallback?.(frame); video.pause(); });
}

function init() {
  cleanup();
  const videos = [...document.querySelectorAll('[data-project-film]')];
  if (!videos.length) return;
  const controller = new AbortController();
  const extension = transparentFilmExtension(videos[0], navigator.vendor);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), compact = matchMedia('(max-width: 620px)');
  const held = matchMedia('(min-width: 1101px) and (min-height: 760px)'); // as in workshop-stage.css
  held.addEventListener('change', init, { signal: controller.signal });
  videos.forEach(video => setup(video, { signal: controller.signal, extension, reduced, compact, held }));
  // The section crossing that line shows its model.
  const chapters = [...document.querySelectorAll('.project-journey-chapter')];
  const current = new IntersectionObserver(entries => {
    const next = entries.findLast(entry => entry.isIntersecting)?.target;
    if (next) chapters.forEach(chapter => chapter.classList.toggle('is-current', chapter === next));
  }, { rootMargin: ARRIVE });
  chapters.forEach(chapter => current.observe(chapter));
  controller.signal.addEventListener('abort', () => current.disconnect());
  cleanup = () => { cleanup = () => {}; controller.abort(); };
}
if (typeof document !== 'undefined') {
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:before-swap', () => cleanup());
}
