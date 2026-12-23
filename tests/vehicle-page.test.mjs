import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORK, defaultState, evaluate, hyperperiod, loadOf, nextMove, responseTime, setWork, simulate } from '../src/scripts/demos/vehicle-rtos/model.js';
import { viewHTML } from '../src/scripts/demos/vehicle-rtos/timeline.js';
import { contextSteps } from '../src/scripts/context-switch.js';
import { vehicle } from '../src/data/chapters/vehicle.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const set = (...pairs) => pairs.map(([work, period], i) => ({ id: `t${i + 1}`, work, period }));
const settings = function* () {
  for (let work = WORK.min; work <= WORK.max; work++) yield { work };
};

test('the simulation matches textbook response times', () => {
  // Joseph and Pandya style examples, worked by hand.
  const cases = [
    [set([3, 7], [3, 12], [5, 20]), [3, 6, 20]],
    [set([1, 4], [2, 6], [3, 12]), [1, 3, 10]],
    [set([40, 100], [40, 150], [100, 350]), [40, 80, 300]],
  ];
  for (const [threads, expected] of cases) {
    const { jobs, late } = simulate(threads);
    assert.equal(late.length, 0);
    threads.forEach((thread, i) => {
      assert.equal(responseTime(threads, i), expected[i]);
      const worst = Math.max(...jobs.filter(job => job.id === thread.id).map(job => job.finish - job.release));
      assert.equal(worst, expected[i]);
    });
  }
});

test('a set over the bound with uneven periods misses, and a harmonic one at 100% does not', () => {
  const uneven = simulate(set([25, 50], [35, 75]));
  assert.equal(uneven.late[0].id, 't2'); assert.equal(uneven.late[0].deadline, 75);
  const harmonic = set([2, 4], [2, 8], [4, 16]);
  assert.equal(loadOf(harmonic), 1); assert.equal(simulate(harmonic).late.length, 0);
});

test('simulation and response-time analysis agree on hundreds of random sets', () => {
  let seed = 7; const random = n => (seed = (seed * 48271) % 2147483647) % n;
  const periods = [10, 12, 15, 20, 30, 40, 60]; let missed = 0;
  for (let i = 0; i < 600; i++) {
    const threads = set(...Array.from({ length: 2 + random(3) }, () => { const period = periods[random(periods.length)]; return [1 + random(Math.ceil(period / 2)), period]; }));
    const { late, runs, until } = simulate(threads);
    threads.forEach((thread, index) => {
      const first = late.some(job => job.id === thread.id);
      assert.equal(first, responseTime(threads, index) === Infinity, JSON.stringify(threads)); missed += first;
    });
    runs.forEach((run, k) => { if (k) assert.ok(run.start >= runs[k - 1].end); });
    assert.ok(runs.reduce((sum, run) => sum + run.end - run.start, 0) <= until);
  }
  assert.ok(missed > 50);
});

test('the car starts from the final firmware: 11% load, LCD above UART, UART done by 120 ms', () => {
  const view = evaluate(defaultState());
  assert.deepEqual(view.order.map(({ id, work, period }) => [id, work, period]), [['pid', 10, 200], ['lcd', 100, 2000], ['uart', 10, 1000]]);
  assert.ok(Math.abs(view.load - .11) < 1e-9); assert.equal(hyperperiod(view.order), 2000);
  assert.equal(responseTime(view.order, 2), 120); assert.equal(view.verdict, 'Every deadline is met');
});

test('slowing PID first makes UART late', () => {
  const start = defaultState(); const next = nextMove(start); assert.equal(next.work, 179);
  assert.equal(evaluate({ ...start, work: 178 }).first, null);
  const late = evaluate({ ...start, work: 179 });
  assert.equal(late.first.id, 'uart'); assert.equal(late.first.deadline, 1000); assert.equal(late.first.done, 5); assert.deepEqual(late.lateNames, ['UART']);
});

test('invalid slider values keep the last good one; the rest are whole and in range', () => {
  const state = defaultState();
  for (const bad of ['', ' ', 'abc', NaN, Infinity, undefined]) assert.equal(setWork(state, bad), state);
  assert.equal(setWork(state, '72.4').work, 72); assert.equal(setWork(state, 4000).work, 200); assert.equal(setWork(state, -5).work, 10);
});

test('every setting has a consistent verdict and work never exceeds a period', () => {
  for (const state of settings()) {
    const view = evaluate(state);
    for (const thread of view.order) assert.ok(thread.work <= thread.period);
    assert.equal(view.tone === 'error', Boolean(view.first));
    assert.doesNotMatch(`${view.verdict} ${view.why}`, /undefined|NaN|Infinity/);
    assert.doesNotMatch(viewHTML(view), /undefined|NaN|Infinity|width:-/);
  }
});

test('the suggested move always lands where its label says', () => {
  for (const state of settings()) {
    const move = nextMove(state);
    const after = evaluate({ ...state, work: move.work });
    if (/one is late/.test(move.label)) assert.ok(after.first);
    if (/fix it/.test(move.label)) assert.equal(after.first, null);
  }
});

test('the context switch says what the wrapper and the C handler each save', () => {
  const save = contextSteps[3].description;
  assert.match(save, /Assembly code saves the other eight registers, R4–R11/); assert.match(save, /C code then saves two stack pointers and a return value/);
  const diagram = read('src/components/ContextSwitch.astro');
  assert.doesNotMatch(diagram, /Save PSP|R4–R11 \+ LR/); assert.equal(diagram.match(/1\. Push R4–R11/g).length, 2);
});

test('the page keeps its claims straight and publishes no kernel code', () => {
  const page = read('src/pages/project-vehicle.astro');
  assert.doesNotMatch(page, /71\.25|Deadline risk|priority-inheritance mutex|<pre|on the bench/i);
  assert.match(page, /less than 10%/); assert.match(page, /encoder telemetry sent over UART/); assert.doesNotMatch(page, /rate.monotonic/i);
  assert.equal(new Set(vehicle.map(({ id }) => id)).size, vehicle.length);
  for (const old of ['controls', 'scheduler']) assert.equal(existsSync(new URL(`../src/scripts/demos/vehicle-rtos/${old}.js`, import.meta.url)), false);
});
