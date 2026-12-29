import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filmSource } from '../src/scripts/project-films.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const films = read('src/scripts/project-films.js');
const stage = read('src/styles/workshop-stage.css');

// A small page: one robot section whose film is watched by the real script.
async function setup({ reduce = false, saveData = false, held = true, refuse = false } = {}) {
  class Element extends EventTarget {
    dataset = {}; classes = new Set();
    classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), toggle: (name, on) => this.classes[on ? 'add' : 'delete'](name) };
  }
  const chapter = new Element(), figure = new Element(), video = new Element(), document = new EventTarget();
  const again = Object.assign(new Element(), { hidden: true });
  figure.closest = () => chapter; figure.querySelector = () => again;
  Object.assign(video, { parentElement: figure, src: '', ended: false, playing: false, plays: 0, canPlayType: type => type.includes('vp9') ? 'probably' : '',
    load() {}, pause() { this.playing = false; },
    async play() { this.plays++; if (refuse) throw new Error('refused'); this.playing = true; this.dispatchEvent(new Event('playing')); } });
  video.dataset.projectFilm = 'robot';
  document.hidden = false;
  document.querySelectorAll = selector => selector === '[data-project-film]' ? [video] : [chapter];
  const observers = [];
  const matchMedia = query => Object.assign(new EventTarget(), { matches: query.includes('reduce') ? reduce : query.includes('min-width') ? held : false });
  class IntersectionObserver { constructor(callback, options = {}) { Object.assign(this, { callback, margin: options.rootMargin ?? '0px', live: true }); observers.push(this); } observe(target) { this.target = target; } disconnect() { this.live = false; } }
  const code = films.replace(/import .*?;\n/, '').replaceAll('export ', '');
  new Function('document', 'matchMedia', 'navigator', 'IntersectionObserver', 'transparentFilmExtension', code)(document, matchMedia, { connection: { saveData }, vendor: '' }, IntersectionObserver, () => '.webm');
  document.dispatchEvent(new Event('astro:page-load'));
  const fire = (margin, isIntersecting, bottom = 100) => observers.filter(o => o.live && o.margin === margin && o.target).forEach(o => o.callback([{ isIntersecting, target: o.target, boundingClientRect: { bottom } }]));
  const arrive = held ? '-60% 0px -40% 0px' : '-35% 0px';
  const frames = []; document.addEventListener('portfolio:robot-frame', event => frames.push(event.detail.frame));
  return { chapter, figure, video, again, document, observers, frames, near: () => fire('60% 0px', true), arrive: () => fire(arrive, true), onscreen: (on, bottom) => fire('0px', on, bottom) };
}

test('a film loads as it comes near and plays when the reader arrives', async () => {
  for (const held of [true, false]) {
    const h = await setup({ held });
    assert.equal(h.video.src, '');
    h.near(); assert.match(h.video.src, /robot-landscape\.webm$/); assert.equal(h.video.plays, 0);
    h.arrive(); assert.equal(h.video.plays, 1);
    assert.ok(h.figure.classes.has('has-film'));
  }
});

test('scrolling away rests the film, and a finished film keeps its last frame', async () => {
  const h = await setup();
  h.arrive(); h.onscreen(false); assert.equal(h.video.playing, false);
  h.onscreen(true); assert.equal(h.video.playing, true);
  h.video.ended = true; h.onscreen(false); h.onscreen(true); h.arrive();
  assert.equal(h.video.plays, 2, 'an ended film is not replayed');
  assert.ok(h.figure.classes.has('has-film'));
});

test('a finished film plays again when clicked, without moving the header robot', async () => {
  const h = await setup();
  h.arrive(); assert.equal(h.again.hidden, true);
  h.video.ended = true; h.video.dispatchEvent(new Event('ended')); assert.equal(h.again.hidden, false);
  h.video.ended = false; h.again.dispatchEvent(new Event('click'));
  assert.equal(h.video.currentTime, 0); assert.equal(h.video.plays, 2);
  h.video.dispatchEvent(new Event('ended')); assert.deepEqual(h.frames, [62]);
});

test('stills stay for reduced motion, Save-Data and a refused play', async () => {
  for (const options of [{ reduce: true }, { saveData: true }]) {
    const h = await setup(options);
    h.near(); h.arrive();
    assert.equal(h.video.src, ''); assert.equal(h.video.plays, 0); assert.equal(h.figure.classes.has('has-film'), false);
  }
  const refused = await setup({ refuse: true });
  refused.arrive(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(refused.figure.classes.has('has-film'), false);
});

test('the header robot learns when the big one has its bottle', async () => {
  const h = await setup();
  h.video.dispatchEvent(new Event('ended')); assert.deepEqual(h.frames, [62]);
  h.onscreen(false, 900); assert.deepEqual(h.frames, [62], 'leaving upward says nothing');
  h.onscreen(false, -10); assert.deepEqual(h.frames, [62, 62]);
});

test('film files exist for every project and size', () => {
  for (const id of ['drive-by-wire', 'robot']) for (const extension of ['.webm', '.mov']) for (const phone of [true, false])
    assert.ok(readFileSync(new URL(`../public${filmSource(id, extension, phone)}`, import.meta.url)).length);
});

test('nothing on the homepage takes over scrolling', () => {
  const entry = read('src/scripts/home-entry.js');
  const scripts = ['project-films', 'matcher-exhibit', 'slow-time', 'workshop', 'bench-craft'];
  for (const name of scripts) {
    assert.ok(entry.includes(`./${name}.js`));
    const code = read(`src/scripts/${name}.js`);
    assert.doesNotMatch(code, /['"](wheel|touchmove)['"]|scrollTo\(/, name);
    // The one adjustment keeps a pressed matcher button in place on a phone.
    if (name !== 'matcher-exhibit') assert.doesNotMatch(code, /scrollBy/, name);
  }
});

test('the script and the styles agree on when the models share one place', () => {
  const query = '(min-width: 1101px) and (min-height: 760px)';
  assert.ok(films.includes(query)); assert.ok(stage.includes(`@media screen and ${query}`));
});
