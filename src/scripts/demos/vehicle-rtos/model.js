// A preemptive fixed-priority scheduler in 1 ms steps, the firmware's own tick.
// Written for this page from the textbook definitions. No DOM and no kernel code.

/** The car's threads, in ms, most urgent first as its final firmware ranks them. */
export const CAR = [
  { id: 'pid', name: 'PID', work: 10, period: 200 },
  { id: 'lcd', name: 'LCD', work: 100, period: 2000 },
  { id: 'uart', name: 'UART', work: 10, period: 1000 },
];
const BUDGET = CAR[0].work;
export const WORK = { min: BUDGET, max: CAR[0].period };

/** `work` is how long PID takes each time. */
export const defaultState = () => ({ work: BUDGET });

/** Whole milliseconds inside the slider's range. Anything else keeps the last good value. */
export function setWork(state, value) {
  const next = typeof value === 'string' && !value.trim() ? NaN : Math.round(Number(value));
  return Number.isFinite(next) ? { ...state, work: Math.min(WORK.max, Math.max(WORK.min, next)) } : state;
}

export const loadOf = threads => threads.reduce((sum, thread) => sum + thread.work / thread.period, 0);

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const hyperperiod = threads => threads.reduce((all, { period }) => all * period / gcd(all, period), 1);

/** Response-time analysis: the longest thread `index` can take from release to
 *  finish, with everything released together. Infinity if it passes its deadline. */
export function responseTime(threads, index) {
  const { work, period } = threads[index];
  let time = work;
  for (;;) {
    if (time > period) return Infinity;
    const next = threads.slice(0, index).reduce((sum, higher) => sum + Math.ceil(time / higher.period) * higher.work, work);
    if (next === time) return time;
    time = next;
  }
}

/** `threads` run most urgent first. All are released together at zero. */
export function simulate(threads, until = hyperperiod(threads)) {
  const runs = [], jobs = [];
  const queues = threads.map(() => []);
  for (let now = 0; now < until; now++) {
    threads.forEach(({ id, work, period }, i) => {
      if (now % period) return;
      const job = { id, release: now, deadline: now + period, left: work, finish: null, late: false };
      jobs.push(job);
      queues[i].push(job);
    });
    const running = queues.find(queue => queue.length);
    if (!running) continue;
    const job = running[0], last = runs.at(-1);
    if (last?.id === job.id && last.end === now) last.end++;
    else runs.push({ id: job.id, start: now, end: now + 1 });
    if (--job.left === 0) { job.finish = now + 1; running.shift(); }
  }
  for (const job of jobs) job.late = job.deadline <= until && (job.finish === null || job.finish > job.deadline);
  const late = jobs.filter(job => job.late).sort((a, b) => a.deadline - b.deadline);
  for (const job of late) {
    const done = runs.filter(run => run.id === job.id && run.start < job.deadline).reduce((sum, run) => sum + Math.min(run.end, job.deadline) - run.start, 0);
    const { work, period } = threads.find(thread => thread.id === job.id);
    job.done = Math.max(0, Math.min(work, done - (job.release / period) * work));
  }
  return { until, runs, jobs, late };
}

const threadsFor = ({ work }) => CAR.map(thread => (thread.id === 'pid' ? { ...thread, work } : thread));
const percent = value => `${Math.round(value * 100)}%`;

/** Everything the page shows for one setting of the controls. */
export function evaluate(state) {
  const order = threadsFor(state);
  const result = simulate(order);
  const load = loadOf(order);
  const first = result.late[0] ?? null;
  const name = id => CAR.find(thread => thread.id === id).name;
  const lateNames = [...new Set(result.late.map(job => name(job.id)))];
  return { state, order, result, load, first, lateNames, ...explain({ state, order, load, first, lateNames }) };
}

function explain({ state, order, load, first, lateNames }) {
  if (first) {
    const at = order.findIndex(thread => thread.id === first.id), thread = order[at];
    const progress = first.done ? `with ${first.done} of its ${thread.work} ms done` : 'before it got to run at all';
    const cause = state.work === WORK.max ? 'PID now fills its whole period, so no thread below it ever runs.'
      : `PID is the slow one, but ${thread.name} ranks ${at === order.length - 1 ? 'last and waits for both of the others' : 'below it and has to wait'}.`;
    return { tone: 'error', verdict: `${lateNames.join(' and ')} ${lateNames.length > 1 ? 'are' : 'is'} late`, why: `${thread.name} reached its deadline at ${first.deadline} ms ${progress}. ${cause}` };
  }
  const why = state.work === BUDGET ? `The processor is free ${percent(1 - load)} of the time. Make PID slower and see which thread is late first.`
    : `The processor is still free ${percent(1 - load)} of the time.`;
  return { tone: 'ok', verdict: 'Every deadline is met', why };
}

/** The next worthwhile place to put the slider, and what to call the button. */
export function nextMove(state) {
  let onTime = WORK.max;
  while (simulate(threadsFor({ work: onTime })).late.length) onTime--;
  return state.work > onTime ? { label: 'Speed PID up to fix it', work: onTime } : { label: 'Slow PID until one is late', work: onTime + 1 };
}
