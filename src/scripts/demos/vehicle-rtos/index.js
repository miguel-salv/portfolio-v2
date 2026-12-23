import { WORK, defaultState, evaluate, nextMove, setWork } from './model.js';
import { viewHTML } from './timeline.js';

const SWEEP_MS = 900;

export function mount(frame) {
  const controller = new AbortController();
  const { signal } = controller;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.createElement('div');
  root.className = 'sched demo-panel';
  root.innerHTML = `
    <div class="sched-view"></div>
    <div class="sched-controls">
      <div class="sched-slow">
        <label class="demo-range"><span>PID work each run</span><output></output><input type="range" min="${WORK.min}" max="${WORK.max}" step="1"></label>
        <div class="demo-controls"><button type="button" class="demo-button demo-button--primary" data-move></button><button type="button" class="demo-button demo-button--quiet" data-reset>Reset</button></div>
      </div>
    </div>
    <p class="sr-only" role="status"></p>`;
  const find = selector => root.querySelector(selector);
  const view = find('.sched-view'), range = find('[type="range"]'), output = find('output');
  const move = find('[data-move]'), live = find('[role="status"]');

  let state = defaultState();
  let sweep = null;
  let announceTimer = 0;

  function render() {
    const result = evaluate(state);
    view.innerHTML = viewHTML(result);
    output.textContent = `${state.work} of ${WORK.max} ms`;
    range.value = state.work;
    range.setAttribute('aria-valuetext', `${state.work} ms. ${result.verdict}`);
    // While the slider is sweeping, the button keeps the name it was pressed under.
    if (!sweep) move.textContent = nextMove(state).label;
    return result;
  }
  // The picture updates on every step. Screen readers hear one summary at rest.
  function settle() {
    const { verdict, why } = render();
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => { live.textContent = `${verdict}. ${why}`; }, 500);
  }
  function stopSweep(finish = false) {
    if (!sweep) return;
    cancelAnimationFrame(sweep.frame);
    const { target } = sweep;
    sweep = null;
    if (finish) state = setWork(state, target);
  }
  function sweepTo(target) {
    if (motion.matches) { state = setWork(state, target); settle(); return; }
    const from = state.work;
    let began = 0;
    const step = now => {
      began ||= now;
      const t = Math.min(1, (now - began) / SWEEP_MS);
      const next = setWork(state, from + (target - from) * (1 - (1 - t) ** 3));
      if (t === 1) { stopSweep(true); settle(); return; }
      if (next.work !== state.work) { state = next; render(); }
      sweep.frame = requestAnimationFrame(step);
    };
    sweep = { target, frame: requestAnimationFrame(step) };
  }
  function show(next) {
    stopSweep();
    state = next;
    settle();
  }

  range.addEventListener('input', () => { stopSweep(); state = setWork(state, range.value); settle(); }, { signal });
  move.addEventListener('click', () => {
    // A second press while it is moving skips to the end.
    if (sweep) { stopSweep(true); settle(); return; }
    sweepTo(nextMove(state).work);
  }, { signal });
  find('[data-reset]').addEventListener('click', () => show(defaultState()), { signal });

  render();
  frame.append(root);

  return {
    pause() { if (sweep) { stopSweep(true); settle(); } },
    resume() {},
    destroy() { stopSweep(); clearTimeout(announceTimer); controller.abort(); },
  };
}
