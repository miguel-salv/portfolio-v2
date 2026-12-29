// A click on the opening photo fades to the next one. The others download only when
// the pointer or the keyboard gets there.
let cleanup = () => {};

function init() {
  cleanup();
  const root = document.querySelector('[data-hero-photos]');
  const button = root?.querySelector('.hero-photo-next');
  const photos = root ? [...root.querySelectorAll('.hero-photo')] : [];
  if (!button || photos.length < 2) return;
  const controller = new AbortController(), { signal } = controller;
  let shown = 0;
  const show = next => photos.forEach((photo, i) => {
    photo.classList.toggle('is-shown', i === next);
    if (i === next) photo.removeAttribute('aria-hidden'); else photo.setAttribute('aria-hidden', 'true');
  });
  const prepare = () => photos.forEach(photo => { photo.hidden = false; });
  button.addEventListener('pointerenter', prepare, { signal });
  button.addEventListener('focus', prepare, { signal });
  button.addEventListener('click', async () => {
    prepare();
    const next = shown = (shown + 1) % photos.length;
    // Wait for the picture, so the frame never fades to nothing.
    try { await photos[next].querySelector('img').decode(); } catch { if (shown === next) shown = photos.findIndex(photo => photo.classList.contains('is-shown')); return; }
    if (shown === next && !signal.aborted) show(next);
  }, { signal });
  show(0);
  button.hidden = false;
  cleanup = () => { cleanup = () => {}; controller.abort(); };
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => cleanup());
