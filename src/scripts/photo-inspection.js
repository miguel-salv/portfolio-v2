import { capturePhoto, flyPhoto } from './photo-motion.js';

// Native dialog supplies focus containment and Escape; full image links are the fallback.
export function mountPhotoInspection(scope = document) {
  const links = [...scope.querySelectorAll('[data-photo-inspect]')];
  if (!links.length || typeof HTMLDialogElement === 'undefined') return () => {};
  const controller = new AbortController();
  const dialog = document.createElement('dialog');
  dialog.className = 'photo-dialog';
  dialog.setAttribute('aria-label', 'Image inspection');
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'photo-dialog-close'; close.textContent = 'Close image';
  const figure = document.createElement('figure');
  const image = document.createElement('img');
  const caption = document.createElement('figcaption');
  const status = document.createElement('p');
  status.className = 'photo-dialog-status'; status.setAttribute('role', 'status');
  const original = document.createElement('a');
  original.textContent = 'Open original image';
  original.setAttribute('data-astro-reload', '');
  original.setAttribute('data-astro-prefetch', 'false');
  const footer = document.createElement('div'); footer.className = 'photo-dialog-footer'; footer.append(caption, original);
  figure.append(image, footer); dialog.append(close, figure, status); document.body.append(dialog);
  let entrance, flight, source, closing = false;
  let opener;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function stopEntrance() {
    entrance?.cancel();
    flight?.cancel();
    entrance = flight = null;
    image.style.visibility = '';
    opener?.classList.remove('is-inspecting');
  }
  function animatePhoto(reverse) {
    if (!source || motion.matches || !image.animate) return;
    flight = flyPhoto(dialog, source, image, 350, reverse);
    if (!flight) return;
    opener.classList.add('is-inspecting');
    image.style.visibility = 'hidden';
    const current = flight;
    current.finished.then(() => {
      if (flight !== current) return;
      flight = null;
      image.style.visibility = '';
      if (reverse) dialog.close();
    }, () => {});
  }
  function dismiss() {
    if (closing || flight || motion.matches) {
      stopEntrance();
      dialog.close();
      return;
    }
    closing = true;
    source = capturePhoto(opener?.closest('.photo-aperture')?.querySelector('img'));
    animatePhoto(true);
    if (!flight) dialog.close();
    else dialog.classList.add('is-closing');
  }
  function interrupt() {
    stopEntrance();
    if (closing && dialog.open) dialog.close();
  }
  const options = { signal: controller.signal };
  links.forEach(link => link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); stopEntrance(); opener = link;
    closing = false;
    const preview = link.closest('.photo-aperture')?.querySelector('img');
    const enclosing = link.closest('figure');
    source = motion.matches ? null : capturePhoto(preview);
    // Keep the already decoded preview behind the original on slow connections.
    image.style.background = source ? `url(${JSON.stringify(source.src)}) center / contain no-repeat` : '';
    image.alt = preview?.alt || 'Project image'; image.src = link.href;
    caption.textContent = enclosing?.querySelector('figcaption')?.textContent.trim() || image.alt;
    original.href = link.href; status.textContent = 'Loading full image…';
    dialog.showModal(); close.focus({ preventScroll: true });
    animatePhoto(false);
    if (!motion.matches && figure.animate) {
      entrance = (flight ? footer : figure).animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 140, delay: flight ? 210 : 0, fill: 'backwards' });
    }
  }, options));
  image.addEventListener('load', () => { image.style.background = ''; status.textContent = ''; }, options);
  image.addEventListener('error', () => { status.textContent = 'The full image couldn’t load. Try opening the original image.'; }, options);
  close.addEventListener('click', dismiss, options);
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); }, options);
  dialog.addEventListener('click', event => { if (event.target === dialog) dismiss(); }, options);
  dialog.addEventListener('close', () => {
    stopEntrance();
    closing = false;
    dialog.classList.remove('is-closing');
    image.style.background = '';
    image.removeAttribute('src');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }, options);
  motion.addEventListener('change', interrupt, options);
  window.addEventListener('resize', interrupt, options);
  return () => { controller.abort(); stopEntrance(); if (dialog.open) dialog.close(); dialog.remove(); };
}
