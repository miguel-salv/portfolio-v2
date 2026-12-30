// Hornet says her line when clicked, with a small hop.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let cleanup = () => {};

function init() {
  cleanup();
  const root = document.querySelector('[data-hornet]');
  const button = root?.querySelector('button'), shout = root?.querySelector('.hornet-shaw'), status = root?.querySelector('[role="status"]');
  if (!button || !shout || !status) return;
  const show = on => { shout.toggleAttribute('hidden', !on); status.textContent = on ? 'Shaw!' : ''; };
  let timer = 0, fade;
  // The word eases out where it stands instead of cutting off.
  const leave = () => {
    status.textContent = '';
    fade = shout.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-in-out', fill: 'forwards' });
    fade.onfinish = () => { show(false); fade.cancel(); };
  };
  const speak = () => {
    clearTimeout(timer);
    fade?.cancel();
    show(true);
    timer = setTimeout(leave, 1000);
    if (reduced.matches) return;
    button.animate([{ transform: 'none' }, { transform: 'translateY(-14%) rotate(-6deg)' }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
    shout.animate([{ opacity: 0, transform: 'translate(-6px, 5px) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
  };
  button.addEventListener('click', speak);
  button.disabled = false;
  cleanup = () => { cleanup = () => {}; clearTimeout(timer); fade?.cancel(); show(false); button.removeEventListener('click', speak); };
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => cleanup());
