import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAP_US, createScenePacer, slowTime } from '../src/scripts/slow-time.js';

test('the studio light is on at both ends of the scene', () => {
  for (const p of [-1, 0, .05, .97, 1, 2]) assert.equal(slowTime(p).dark, false);
  assert.equal(slowTime(.5).dark, true);
});

test('at normal speed the lamps are always the same, about two flashes a second', () => {
  let flashes = 0, last = 0;
  for (let ms = 0; ms < 3380; ms += 10) {
    const { front, rear } = slowTime(.2, ms);
    assert.equal(front, rear);
    if (front && !last) flashes++;
    last = front;
  }
  assert.equal(flashes, 6);
  assert.equal(slowTime(.2, 100, true).front, 1, 'paused motion holds both lamps lit');
});

test('slowed, the front lamp leads the rear by the measured gap', () => {
  let front = null, rear = null, time = -1;
  for (let p = .22; p < .68; p += .0005) {
    const state = slowTime(p);
    assert.ok(state.time >= time, 'the clock never runs backwards on the way down');
    assert.ok(state.time <= GAP_US);
    assert.ok(state.rear <= state.front);
    time = state.time;
    if (front === null && state.front === 1) front = p;
    if (rear === null && state.rear === 1) rear = p;
  }
  assert.equal(time, GAP_US);
  const wait = rear - front, payoff = .68 - rear;
  assert.ok(wait > .2 && payoff > .2, 'the gap and the lamp that ends it both get time');
  assert.equal(slowTime(.679).beat, 'later');
  assert.equal(slowTime(.681).beat, 'scope');
});

const fling = (from, to, frame = 16) => {
  const pacer = createScenePacer(), seen = new Set();
  let at = from, ms = 0;
  for (; at < to && ms < 9000; ms += frame) { at = pacer.limit(at, to, ms); seen.add(slowTime(at).beat); }
  return { ms, seen };
};

test('a fling plays every beat instead of jumping the scene', () => {
  const pacer = createScenePacer();
  assert.ok(pacer.limit(-1, 3, 0) < .1, 'it is caught at the start');
  assert.equal(pacer.goal(-1, 3), .82, 'and comes to rest on the real reading');
  assert.equal(slowTime(.82).beat, 'scope');
  const { ms, seen } = fling(-1, .82);
  assert.ok(ms > 2000 && ms < 3000, `took ${ms}ms`);
  assert.deepEqual([...seen], ['studio', 'together', 'slow', 'front', 'later', 'scope']);
});

test('slow scrolling, scrolling back and leaving are never held', () => {
  const pacer = createScenePacer();
  let at = .1;
  for (let ms = 0; ms < 5000; ms += 16, at += .002) assert.equal(pacer.limit(at, at + .002, ms), at + .002);
  assert.equal(pacer.limit(.6, -2, 5000), -2);
  assert.equal(pacer.limit(.97, 4, 5010), 4);
  assert.equal(pacer.limit(-2, -1, 5020), -1);
  assert.equal(pacer.goal(.85, 3), 3, 'the next flick leaves');
});
