// The opening picture, alive. At rest the matcher blinks, looks around and winks when pressed. On scroll it rises off the
// bench with its shadow under it; its cable draws tight, pops out and falls, and the plasma goes with it. Scroll back and
// the cable goes in first, then the plasma strikes. The journey (project-journey.js) still owns the way from the bench to
// the matcher section. This draws the machine turning on that path, adds the arc past the headline, and hands over to
// the section's own film once both show the same frame.
import { REST, END, POP, DIP_MS, clamp, ease, up, rest, crossing, detune, dipAt } from './hero-path.js';
import { MAPS, TALL, MOODS, drawFace, glance, tuning } from './hero-face.js';
import { createBench } from './hero-bench.js';

const ROOT = '/assets/hero/', TURNS = 20, SHARED = 13, COLD = 5;
// The scroll positions the shadows were rendered at; with the plasma lit only the first LIT are ever seen.
const POSES = [0, .008, .016, .026, .038, .052, .07, .09, .115, .145, .18, .22, .27, .33], LIT = 11;
// The cable: drawn tight while q moves through PULL, then FALL pictures of it dropping.
const PULL = [0, .01, .02, .03, .04, .05, .06, .07, .08, .09, .10, .115, POP], FALL = 22, CABLES = PULL.length + FALL;
const DROP_MS = 920, PLUG_MS = 380;
const seenLit = i => i < PULL.length + 9, seenOut = i => i >= PULL.length || i % 2 === 0;
const two = n => String(n).padStart(2, '0');

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const plain = matchMedia('(forced-colors: active)');
const tall = matchMedia('(max-aspect-ratio: 31/40), (max-width: 599px) and (max-aspect-ratio: 9/10)');
const roomy = matchMedia('(min-width: 1101px) and (min-height: 760px)'); // where the journey pins its stage

async function decode(src, priority = 'low') {
  const image = new Image(); image.fetchPriority = priority; image.src = src;
  await image.decode(); return image;
}
// The big pictures are AVIF, which keeps the wood grain that WebP smears; WebP is there for browsers without it.
const decodeBig = (src, priority) => decode(src + '.avif', priority).catch(() => decode(src + '.webp', priority));

function mount(hero) {
  const controller = new AbortController(), { signal } = controller;
  const root = document.documentElement, picture = hero.querySelector('.hero-picture'), machine = hero.querySelector('.hero-machine');
  const button = hero.querySelector('[data-matcher-greeting]');
  const canvas = Object.assign(document.createElement('canvas'), { className: 'hero-carried', width: 1200, height: 900 });
  canvas.setAttribute('aria-hidden', 'true'); canvas.style.visibility = 'hidden';
  const ctx = canvas.getContext('2d');
  const themeName = () => root.dataset.theme === 'dark' ? 'dark' : 'light';
  let bench = null, scene = null, loading = null, failed = false, engaged = false, disposed = false;
  let q = 0, along = 0, scrolled = 0, unit = 1, header = 57, view = [0, 0, 1, 1], total = 1, frame = 0, shown = '', tip = Infinity;
  const allowed = () => roomy.matches && !tall.matches && !calm.matches && !plain.matches && !failed && !navigator.connection?.saveData;

  hero.dataset.lift = '';
  document.body.append(canvas);

  // ---- loading: everything for one theme, or nothing
  async function load(theme) {
    if (disposed || loading?.theme === theme || !allowed()) return;
    if (scene?.theme === theme) { loading = null; return; }
    const mine = loading = { theme }; // a newer load, or none, cancels this one
    const at = ROOT + theme + '/', next = { theme, turn: [], cold: [], tex: {} }, jobs = [];
    const free = () => { [...next.turn, ...next.cold].forEach(b => b?.close()); bench?.free(next.tex); };
    const texture = (name, big) => jobs.push(async () => { const image = await (big ? decodeBig(at + name) : decode(at + name + '.webp')); next.tex[name] = bench.texture(image); });
    const bitmap = (list, i, src) => jobs.push(async () => { list[i] = await createImageBitmap(await decode(src)); });
    try {
      await decodeBig(at + 'wide'); // the picture itself comes first
      bench ??= createBench(() => { failed = true; stop(); });
      if (!bench) { failed = true; return; }
      ['lit', 'out'].forEach(name => texture(name, true));
      for (let i = 0; i < CABLES; i++) { if (seenLit(i)) texture('cable-lit-' + two(i)); if (seenOut(i)) texture('cable-out-' + two(i)); }
      for (let i = 0; i < POSES.length; i++) { if (i < LIT) texture('shadow-lit-' + two(i)); texture('shadow-out-' + two(i)); }
      for (let i = 0; i < TURNS; i++) bitmap(next.turn, i, i < SHARED ? at + 'turn-' + two(i) + '.webp' : ROOT + 'turn/' + two(i) + '.webp');
      for (let i = 0; i < COLD; i++) bitmap(next.cold, i, at + 'cold-' + two(i) + '.webp');
      const work = async () => { for (let job; !disposed && loading === mine && (job = jobs.shift());) await job(); };
      await Promise.all(Array.from({ length: 6 }, work));
      if (disposed || loading !== mine || !allowed()) return free();
      loading = null;
      show(next);
    } catch {
      free();
      if (loading === mine && scene && scene.theme !== light) { engaged = false; queue(); } // better still than in the wrong light
    } finally { if (loading === mine) loading = null; }
  }
  function show(next) {
    // Halfway through the lift the old theme stays until the new one can take over in the same pose.
    const last = scene, ghosts = engaged && along < 1 && last ? [bench.element, canvas].map(ghost) : [];
    scene = next; shown = '';
    if (last) { [...last.turn, ...last.cold].forEach(b => b.close()); bench.free(last.tex); }
    paint();
    ghosts.forEach(dissolve);
  }
  function stop() { engaged = false; loading = null; queue(); }

  // ---- changing the light. The old picture covers the new one until that has arrived, then fades. The button can be
  // pressed at any speed: the latest press decides, there is at most one cover, and a fade once started runs to its end
  // with anything newer underneath it.
  const dissolve = node => {
    if (!node.animate || calm.matches) { node.remove(); return; }
    node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }).finished.finally(() => node.remove());
  };
  const followers = new Set();
  function ghost(source) {
    if (source === bench.element) paint(true); // its pixels last only until the frame ends
    const copy = source.cloneNode(); copy.getContext('2d').drawImage(source, 0, 0);
    copy.classList.add('hero-ghost'); copy.dataset.light = scene.theme;
    source.after(copy); if (source === canvas) followers.add(copy);
    return copy;
  }
  let light = themeName(), cover = null, press = 0, loadTimer = 0;
  // The words follow what can be seen, which can lag behind the page: every fading picture counts by how much of it still
  // shows, and the words change on the frame where dark ink and light ink read equally well.
  let watching = 0;
  function tint() {
    const fading = hero.querySelectorAll('.hero-ghost:is(.hero-picture, .hero-bench)');
    let dark = +((engaged && along < 1 ? scene.theme : light) === 'dark');
    for (const node of fading) dark += (+(node.dataset.light === 'dark') - dark) * getComputedStyle(node).opacity;
    const seen = dark > .42 ? 'dark' : 'light';
    if (seen === light) delete hero.dataset.words; else if (hero.dataset.words !== seen) hero.dataset.words = seen;
    if (fading.length && !watching) watching = requestAnimationFrame(() => { watching = 0; if (!disposed) tint(); });
  }
  function uncover() { if (!cover) return; const { node } = cover; cover = null; dissolve(node); tint(); }
  const kept = new Map(); // both themes' first pictures stay decoded once seen
  const first = theme => Promise.all((tall.matches ? ['tall'] : ['wide', 'turn-00']).map(async name => {
    const src = ROOT + theme + '/' + name; if (!kept.has(src)) kept.set(src, await (name === 'turn-00' ? decode(src + '.webp', 'high') : decodeBig(src, 'high')));
  }));
  function relight() {
    const now = themeName(); if (now === light) return;
    const was = light, mine = ++press; light = now; loading = null;
    clearTimeout(loadTimer); loadTimer = setTimeout(() => load(light), 220); // wait for the last press of a run
    if (engaged && (scene.theme === now || (scrolled > 3 && along < 1))) { uncover(); paint(); return; }
    if (!cover) {
      const theme = engaged && along < 1 ? scene.theme : was;
      quiet();
      const node = picture.cloneNode(true); node.classList.add('hero-ghost'); node.dataset.light = theme;
      node.removeAttribute('role'); node.removeAttribute('aria-label'); node.setAttribute('aria-hidden', 'true');
      cover = { node, theme }; picture.after(node);
    }
    engaged = false; paint();
    if (cover.theme === now) { uncover(); return; }
    const late = new Promise(done => setTimeout(done, 4000));
    Promise.race([first(now), late]).catch(() => {}).then(() => { if (mine === press && !disposed) uncover(); });
  }

  // ---- where the page is
  const track = document.querySelector('[data-journey-track]');
  function measure() {
    const box = hero.getBoundingClientRect(), set = picture.getBoundingClientRect(); if (!set.width) return;
    unit = set.width / (tall.matches ? 780 : 2720);
    view = [(box.left - set.left) / unit - 640, (box.top - set.top) / unit - 960, box.width / unit, box.height / unit];
    header = parseFloat(getComputedStyle(root).getPropertyValue('--header-offset')) || 57;
    total = Math.max(1, track ? track.getBoundingClientRect().top + scrollY - header : innerHeight);
    along = clamp(scrollY / total); scrolled = Math.max(0, scrollY) / unit;
    q = along >= 1 ? 1 : clamp(scrolled / END); // the same small lift pops the cable in every window
  }
  function queue() { if (!frame && !disposed) frame = requestAnimationFrame(() => { frame = 0; measure(); mind(); paint(); }); }

  // The part of the arc beyond the plain lift follows the page with a little weight, so a mouse wheel's steps don't show.
  let carry = 0, seen = 0;
  function weigh(want) {
    const now = performance.now(), dt = Math.min(64, now - seen); seen = now;
    carry += (want - carry) * (1 - Math.exp(-dt / 70));
    if (Math.abs(want - carry) < .15) carry = want; else queue();
    return carry;
  }

  // ---- drawing
  function paint(benchOnly = false) {
    const live = allowed() && scene, layer = document.querySelector('.hero-matcher-handoff');
    // Take over only while the matcher sits still or is out of sight, so nothing ever jumps.
    if (!live) engaged = false;
    else if (!engaged && layer && scene.theme === light && (scrolled <= 3 || along >= 1)) { engaged = true; settle(); }
    hero.classList.toggle('is-carried', engaged);
    if (!engaged) {
      canvas.style.visibility = 'hidden'; bench?.element.remove(); shown = '';
      if (layer) layer.style.translate = '';
      delete hero.dataset.holding; tint();
      root.style.setProperty('--hero-seat', ease((along - .86) / .12)); root.style.setProperty('--hero-film', ease((along - .72) / .2));
      return;
    }
    const box = picture.getBoundingClientRect(), visible = !layer.hidden && layer.style.transform;
    // Where the journey would put the machine now. In Tune it puts it away, so the hero picks up the one Tune shows.
    const from = { left: box.left + (640 + REST[0] - 418.825) * unit, top: box.top + scrollY + (960 + REST[1] - 314.12) * unit, size: 837.65 * unit }, s = 1 - (1 - along) ** 3;
    let pose;
    if (visible) {
      const m = new DOMMatrix(layer.style.transform); pose = { left: m.e, top: m.f, size: m.a * 1920 };
    } else {
      const tuned = document.querySelector('.matcher-ink img')?.getBoundingClientRect(), to = tuned?.width ? { left: tuned.left, top: tuned.top, size: tuned.width } : from;
      pose = Object.fromEntries(Object.keys(from).map(k => [k, from[k] + (to[k] - from[k]) * s]));
    }
    const middle = pose.top + pose.size * .375;
    const path = crossing(scrolled, { pose: middle / unit, size: pose.size / unit, top: view[1], total: total / unit, header: header / unit });
    tip = path.tip;
    const lift = along >= 1 ? carry = 0 : (-up(q * END) + weigh(path.shift + up(q * END))) * unit;
    if (!benchOnly) {
      const f = ease((q - .01) / .58) * (TURNS - 1), i = Math.round(f), mood = i < MAPS.length ? expression() : null, key = [scene.theme, i, i < COLD ? dimmed().toFixed(2) : '', mood?.id].join();
      if (key !== shown) {
        ctx.globalAlpha = 1; ctx.clearRect(0, 0, 1200, 900); ctx.drawImage(scene.turn[i], 0, 0, 1200, 900);
        if (i < COLD && dimmed() > 0) { ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = dimmed(); ctx.drawImage(scene.cold[i], 0, 0, 1200, 900); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
        drawFace(ctx, MAPS[i], mood?.look); shown = key;
      }
      const film = q >= .60 ? 1 : 0, opacity = visible ? 1 - clamp((q - .60) / .05) : ease((1 - along) / .04); // the last frame is the film's first
      root.style.setProperty('--hero-film', film); root.style.setProperty('--hero-seat', ease((along - .86) / .12));
      hero.toggleAttribute('data-holding', !visible && along > 0 && along < .96);
      layer.style.translate = `0 ${lift}px`;
      // Once it lifts, a picture still fading out keeps its bench but not its matcher, or there would be two.
      if (scrolled > 3) hero.querySelectorAll('.hero-picture.hero-ghost .hero-machine').forEach(node => { node.style.visibility = 'hidden'; });
      canvas.style.opacity = opacity; canvas.style.visibility = opacity > 0 ? '' : 'hidden';
      // At rest it lies in the picture, under the display's button; once the page moves it has to travel over the sections.
      const atRest = scrollY <= 3, host = atRest ? hero : document.body, origin = atRest ? hero.getBoundingClientRect() : { left: 0, top: 0 };
      if (canvas.parentNode !== host) atRest ? picture.after(canvas) : host.append(canvas);
      canvas.style.transform = `translate3d(${pose.left - origin.left}px,${pose.top + lift - origin.top}px,0) scale(${pose.size / 1200})`;
      for (const copy of followers) {
        if (!copy.isConnected) { followers.delete(copy); continue; }
        if (copy.parentNode !== canvas.parentNode) canvas.after(copy);
        copy.style.transform = canvas.style.transform;
      }
    }
    const here = q > 0 ? [(pose.left + pose.size / 2 - box.left) / unit - 640, (middle + lift - box.top) / unit - 960] : REST;
    const h = Math.min(q, .2); // once it is off the bench, its shadow keeps the shape it had when it left
    const near = (count, kind) => {
      let i = 0; while (i < count - 2 && POSES[i + 1] <= h) i++;
      const slide = j => { if (!j && !q) return [0, 0]; const r = rest(POSES[j]); return [here[0] - r[0], here[1] - r[1]]; };
      return { a: scene.tex[kind + two(i)], b: scene.tex[kind + two(i + 1)], da: slide(i), db: slide(i + 1), t: clamp((h - POSES[i]) / (POSES[i + 1] - POSES[i])) };
    };
    const rope = kind => { let i = Math.round(cable); while (!scene.tex[kind + two(i)]) i--; return scene.tex[kind + two(i)]; };
    bench.draw({ view, unit, force: benchOnly, out, dip, lit: scene.tex.lit, unlit: scene.tex.out, ropeLit: rope('cable-lit-'), ropeOut: rope('cable-out-'),
      shadeLit: near(LIT, 'shadow-lit-'), shadeOut: near(POSES.length, 'shadow-out-'), gone: ease((scrolled - tip + 80) / 90), lip: ease((scrolled - 170) / 40) });
    if (!bench.element.isConnected) picture.after(bench.element);
    tint();
  }

  // ---- the cable and the plasma keep their own time, however fast the page moves
  let dead = false, out = 0, cable = 0, wasOut = 0, hung = 0, since = 0, raf = 0;
  const held = () => { let i = 0; while (i < PULL.length - 1 && q >= (PULL[i] + PULL[i + 1]) / 2) i++; return i; };
  function settle() { cancelAnimationFrame(raf); raf = 0; dip = 0; dead = q > POP; out = dead ? 1 : 0; cable = dead ? CABLES - 1 : held(); }
  function mind() {
    if (!engaged) return;
    const next = dead ? q > POP - .025 : q > POP;
    if (next !== dead) {
      dead = next; wasOut = dimmed(); dip = 0; hung = cable; since = performance.now(); raf ||= requestAnimationFrame(tick);
      say(dead ? 'oh' : null, 750);
    } else if (!dead && !raf) cable = held();
  }
  function tick(now) {
    raf = 0; const ms = Math.max(0, now - since); let done;
    if (dead) { // it flickers once, then goes
      const t = ms / 420, k = t < .16 ? .55 * ease(t / .16) : t < .38 ? .55 - .35 * ease((t - .16) / .22) : .2 + .8 * ease((t - .38) / .62);
      out = t >= 1 ? 1 : Math.max(wasOut, k); cable = Math.max(hung, Math.min(CABLES - 1, PULL.length + Math.floor(ms / DROP_MS * FALL))); done = t >= 1 && ms >= DROP_MS;
    } else {
      const t = (ms - PLUG_MS) / 520, k = t < .14 ? 1 - .5 * ease(t / .14) : t < .34 ? .5 + .4 * ease((t - .14) / .2) : .9 * (1 - ease((t - .34) / .66));
      cable = hung + (held() - hung) * ease(ms / PLUG_MS); if (t > 0) out = t >= 1 ? 0 : Math.min(wasOut, k); done = t >= 1;
      if (done) say('blink', 130);
    }
    paint(); if (!done && engaged) raf = requestAnimationFrame(tick);
  }

  // ---- now and then the plasma dips: the matcher looks over and tunes the light back
  let dip = 0, dipSince = 0, dipRaf = 0, dipTimer = 0;
  const dimmed = () => 1 - (1 - out) * (1 - dip);
  function dipTick(now) {
    dipRaf = 0;
    if (disposed || !engaged || dead || !dipSince) { dip = 0; dipSince = 0; return; }
    const ms = Math.max(0, now - dipSince); dip = dipAt(ms);
    if (ms < DIP_MS) dipRaf = requestAnimationFrame(dipTick); else dipSince = 0;
    paint();
    if (!dipSince) say('proud', 700);
  }
  function dips(wait) {
    clearTimeout(dipTimer);
    if (disposed || calm.matches || plain.matches) return;
    dipTimer = setTimeout(() => {
      const free = engaged && !dead && !raf && !dipSince && !brief && !cover && !document.hidden && scrollY <= 3;
      if (free) { dipSince = performance.now(); dipRaf = requestAnimationFrame(dipTick); say('tune', DIP_MS + 200); }
      dips(free ? 45000 + Math.random() * 30000 : 5000);
    }, wait);
  }

  // ---- the face
  let brief = null, briefTimer = 0, idleTimer = 0, aside = [0, 0], small = null, smallFor = '';
  const awake = () => !document.hidden && scrollY < innerHeight * .6;
  function expression() {
    if (brief === 'tune') { const ms = performance.now() - dipSince, look = tuning(ms, detune(ms)); return { id: 'tune' + look.eyes[0] + look.mouth, look }; }
    const id = brief || (dead ? 'sad' : engaged && q > .055 ? 'up' : aside.some(Boolean) ? 'look' + aside : 'smile');
    return { id, look: MOODS[id] || glance(...aside) };
  }
  function say(id, ms) { clearTimeout(briefTimer); brief = id; if (id) briefTimer = setTimeout(() => { brief = null; react(); }, ms); react(); }
  function quiet() { clearTimeout(briefTimer); brief = null; aside = [0, 0]; react(); }
  function react() { if (disposed) return; if (engaged) paint(); else restingFace(); }
  // Where nothing is lifted, a small canvas lies over the display and shows only when the face changes.
  async function restingFace() {
    const face = expression(), shape = tall.matches ? 'tall' : 'wide';
    if (!face.look || (!face.look.eyes && !face.look.mouth)) { if (small) small.style.visibility = 'hidden'; return; }
    const area = shape === 'tall' ? [430, 2100, 370, 200, 1560, 3480] : [400, 350, 350, 180, 1200, 900], map = shape === 'tall' ? TALL : MAPS[0];
    const image = await (shape === 'tall' ? decodeBig(ROOT + light + '/tall') : decode(ROOT + light + '/turn-00.webp')).catch(() => null);
    if (!image || disposed || engaged || expression().id !== face.id) return;
    if (!small) { small = document.createElement('canvas'); small.className = 'hero-face'; small.setAttribute('aria-hidden', 'true'); }
    const host = shape === 'tall' ? picture : machine; if (small.parentNode !== host) host.append(small);
    const [x, y, w, h, iw, ih] = area;
    if (smallFor !== shape) { smallFor = shape; small.width = w; small.height = h; Object.assign(small.style, { left: x / iw * 100 + '%', top: y / ih * 100 + '%', width: w / iw * 100 + '%', height: h / ih * 100 + '%' }); }
    const brush = small.getContext('2d'); brush.clearRect(0, 0, w, h); brush.drawImage(image, x, y, w, h, 0, 0, w, h);
    drawFace(brush, [...map.slice(0, 4), map[4] - x, map[5] - y], face.look); small.style.visibility = '';
  }
  function idle() {
    clearTimeout(idleTimer);
    if (disposed || calm.matches || plain.matches) return;
    idleTimer = setTimeout(() => { if (awake() && !brief && !dead && !(engaged && q > .055)) say('blink', 130); idle(); }, 3200 + Math.random() * 4200);
  }
  if (button) {
    button.hidden = false;
    button.addEventListener('click', () => say(dead ? 'oh' : 'wink', 900), { signal });
  }
  let glanceTimer = 0;
  const look = (x, y) => { clearTimeout(glanceTimer); glanceTimer = setTimeout(() => { if (x === aside[0] && y === aside[1]) return; aside = [x, y]; if (!brief && !dead) react(); }, 90); };
  hero.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || calm.matches || plain.matches || scrollY > 3 || !button) return;
    const r = button.getBoundingClientRect(), dx = event.clientX - r.left - r.width / 2, dy = event.clientY - r.top - r.height / 2, far = r.width * .8;
    look(Math.abs(dx) > far ? Math.sign(dx) : 0, Math.abs(dy) > far ? Math.sign(dy) : 0);
  }, { signal, passive: true });
  hero.addEventListener('pointerleave', () => look(0, 0), { signal });

  // ---- wiring
  const refresh = () => { load(light); queue(); };
  addEventListener('scroll', () => { if (scrollY > 3) aside = [0, 0]; queue(); }, { signal, passive: true });
  addEventListener('resize', refresh, { signal, passive: true });
  for (const query of [calm, plain, tall, roomy]) query.addEventListener('change', () => { quiet(); refresh(); idle(); dips(5000); }, { signal });
  document.addEventListener('portfolio:hero-matcher-progress', queue, { signal });
  const themes = new MutationObserver(relight); themes.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  // The other theme's picture starts loading when someone reaches for the switch.
  const toggle = document.querySelector('[data-theme-toggle]');
  const warm = () => first(light === 'dark' ? 'light' : 'dark').catch(() => {});
  for (const type of ['pointerenter', 'focus']) toggle?.addEventListener(type, warm, { signal });

  measure(); paint(); load(light); idle(); dips(5000);
  let again = false; try { again = Boolean(sessionStorage.getItem('portfolio-home-seen')); } catch {}
  if (again && !calm.matches && scrollY <= 3) setTimeout(() => { if (!disposed && awake() && !brief && !dead) say('wink', 800); }, 1400);

  return () => {
    disposed = true; controller.abort(); themes.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(raf); cancelAnimationFrame(dipRaf); cancelAnimationFrame(watching);
    [briefTimer, dipTimer, idleTimer, glanceTimer, loadTimer].forEach(clearTimeout);
    if (scene) { [...scene.turn, ...scene.cold].forEach(b => b.close()); bench.free(scene.tex); }
    bench?.destroy(); canvas.remove(); small?.remove(); followers.forEach(node => node.remove());
    hero.querySelectorAll('.hero-ghost').forEach(node => node.remove());
    hero.classList.remove('is-carried'); ['lift', 'words', 'holding'].forEach(name => delete hero.dataset[name]);
    for (const name of ['--hero-film', '--hero-seat']) root.style.removeProperty(name);
  };
}

let mounted = null, unmount = () => {};
function init() {
  const hero = document.querySelector('[data-workshop-hero]');
  if (hero === mounted) return;
  unmount(); unmount = () => {}; mounted = hero;
  if (hero) unmount = mount(hero);
}
init();
document.addEventListener('astro:after-swap', init);
document.addEventListener('astro:page-load', init);
