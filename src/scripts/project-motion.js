import { capturePhoto, flyPhoto } from './photo-motion.js';

// Astro restores the homepage's scroll position after the journey has measured
// its chapters. Wait for that layout before choosing the return rectangle.
export function installProjectMotion(motion) {
  let trip;
  function stop() {
    trip?.abort();
    trip = null;
  }
  motion.addEventListener('change', stop);

  document.addEventListener('astro:before-preparation', event => {
    stop();
    if (motion.matches || event.from.pathname === event.to.pathname) return;
    const link = event.sourceElement?.closest('a');
    const shutter = link?.hasAttribute('data-shutter') && document.startViewTransition;
    const returning = document.body.classList.contains('project-page') &&
      event.to.pathname === '/' && (link?.matches('.project-return') || event.navigationType === 'traverse');
    const expanding = link?.hasAttribute('data-cinematic-card') && document.querySelector('.project-flip-clone');
    if (!shutter && !returning && !expanding) return;

    const controller = new AbortController();
    trip = controller;
    const { signal } = controller;
    const interrupt = () => controller.abort();
    event.signal.addEventListener('abort', interrupt, { once: true, signal });
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'resize']) {
      window.addEventListener(type, interrupt, { passive: true, signal });
    }

    if (shutter) {
      const root = document.documentElement;
      root.dataset.shutterActive = '';
      signal.addEventListener('abort', () => delete root.dataset.shutterActive);
      document.addEventListener('astro:before-swap', swap => {
        swap.newDocument.documentElement.dataset.shutterActive = '';
        const transition = swap.viewTransition;
        signal.addEventListener('abort', () => transition.skipTransition(), { once: true });
        transition.finished.then(interrupt, interrupt);
      }, { once: true, signal });
      return;
    }

    if (expanding) {
      // The persistent clone stays outside these fading layers.
      for (const node of document.querySelectorAll('main, .hero-matcher-handoff')) {
        const fade = node.animate([{ opacity: 1 }, { opacity: .25 }], { duration: 120, fill: 'forwards' });
        signal.addEventListener('abort', () => fade.cancel());
      }
      document.addEventListener('astro:after-swap', interrupt, { once: true, signal });
      return;
    }

    const cover = document.querySelector('.project-hero-media [data-project-cover]');
    const id = cover?.dataset.projectCover;
    const source = capturePhoto(cover?.querySelector('img')) ||
      capturePhoto(link?.querySelector('[data-project-cover] img'));
    const timeout = setTimeout(interrupt, 4000);
    signal.addEventListener('abort', () => clearTimeout(timeout));
    document.addEventListener('portfolio:scroll-restored', () => {
      const target = document.querySelector(`.home-story [data-project-cover="${id}"] img`);
      const flight = source && target && flyPhoto(document.body, source, target, 460);
      const fade = document.querySelector('main').animate([{ opacity: .15 }, { opacity: 1 }],
        { duration: flight ? 300 : 180, easing: 'ease-out' });
      if (flight) {
        target.style.visibility = 'hidden';
        signal.addEventListener('abort', () => {
          flight.cancel();
          target.style.visibility = '';
        });
      }
      signal.addEventListener('abort', () => fade.cancel());
      (flight || fade).finished.then(interrupt, interrupt);
    }, { once: true, signal });
  });
}
