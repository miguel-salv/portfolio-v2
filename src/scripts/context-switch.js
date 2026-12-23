// A conceptual trace of the documented RTOS, advanced only by the visitor.
export const contextSteps = [
  { title: 'Thread A is running', description: 'Thread A uses its own stack. The kernel keeps a second, private stack for each thread.', nodes: ['thread-a'], edge: null },
  { title: 'SysTick requests a switch', description: 'SysTick is a timer. When it interrupts, the processor saves eight registers on Thread A’s stack, and the kernel asks for a switch.', nodes: ['tick'], edge: 'tick' },
  { title: 'PendSV takes over', description: 'PendSV is a handler meant for this job. It runs once SysTick has finished, on the kernel’s stack.', nodes: ['handler'], edge: 'handler' },
  { title: 'Save Thread A’s context', description: 'Assembly code saves the other eight registers, R4–R11. C code then saves two stack pointers and a return value.', nodes: ['handler', 'save', 'store'], edge: null },
  { title: 'Choose the next runnable thread', description: 'The scheduler picks the highest-priority thread that is ready to run. Here, that is Thread B.', nodes: ['handler', 'tcb', 'select'], edge: 'tcb' },
  { title: 'Restore Thread B’s context', description: 'Still in PendSV, the same steps run in reverse, this time with the values saved for Thread B.', nodes: ['handler', 'restore'], edge: 'restore' },
  { title: 'Thread B resumes', description: 'On the way out, the processor restores the first eight registers from Thread B’s stack. Thread B carries on where it stopped.', nodes: ['thread-b'], edge: 'thread-b' },
];

export function mountContextSwitch(root) {
  const controller = new AbortController();
  const controls = root.querySelector('[data-context-controls]');
  const next = root.querySelector('[data-context-next]');
  const back = root.querySelector('[data-context-back]');
  const reset = root.querySelector('[data-context-reset]');
  const count = root.querySelector('[data-context-count]');
  const title = root.querySelector('[data-context-title]');
  const description = root.querySelector('[data-context-description]');
  const nodes = [...root.querySelectorAll('[data-context-node]')];
  const edges = [...root.querySelectorAll('[data-context-edge]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = -1;
  let traces = [];
  function render(value) {
    index = Math.max(-1, Math.min(contextSteps.length - 1, value));
    traces.forEach(animation => animation.cancel());
    traces = [];
    const step = contextSteps[index];
    root.classList.toggle('is-stepping', Boolean(step));
    nodes.forEach(node => node.classList.toggle('is-current', Boolean(step?.nodes.includes(node.dataset.contextNode))));
    edges.forEach(edge => {
      const active = edge.dataset.contextEdge === step?.edge;
      edge.classList.toggle('is-current', active);
      if (active && !motion.matches && edge.animate) traces.push(edge.animate([{ strokeDasharray: '1', strokeDashoffset: 1 }, { strokeDasharray: '1', strokeDashoffset: 0 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' }));
    });
    count.textContent = step ? `${index + 1} / ${contextSteps.length}` : 'Overview';
    title.textContent = step?.title || 'The complete context switch';
    description.textContent = step?.description || 'Follow one switch from Thread A to Thread B.';
    next.firstChild.textContent = index < 0 ? 'Step through' : index === contextSteps.length - 1 ? 'Replay' : 'Next step';
    back.disabled = index <= 0;
    reset.disabled = index < 0;
    // Keep the diagram beside the explanation after the browser scrolls a
    // distant button into view. Never move a figure too tall for the viewport.
    const rect = root.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(root).scrollMarginTop) || 0;
    if (step && rect.height + inset <= innerHeight && (rect.top < inset || rect.bottom > innerHeight)) root.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  const options = { signal: controller.signal };
  next.addEventListener('click', () => render(index === contextSteps.length - 1 ? 0 : index + 1), options);
  back.addEventListener('click', () => render(index - 1), options);
  reset.addEventListener('click', () => render(-1), options);
  motion.addEventListener('change', () => { traces.forEach(animation => animation.cancel()); traces = []; }, options);
  controls.hidden = false;
  return () => { controller.abort(); traces.forEach(animation => animation.cancel()); };
}
