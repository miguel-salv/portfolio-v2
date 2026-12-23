import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegister } from '../src/scripts/ink-register.js';

const settle = (register, frame = 16, limit = 400) => {
  let frames = 0;
  while (!register.step(frame)) if (++frames > limit) assert.fail('the plates never matched');
  return frames * frame;
};

test('the opening holds, then matches exactly within two seconds', () => {
  const register = createRegister();
  register.set(1, -1, 420);
  register.step(400);
  assert.deepEqual({ ...register.at }, { x: 1, r: -1 });
  const time = settle(register);
  assert.ok(time < 1600, `took ${time}ms after the hold`);
  assert.deepEqual({ ...register.at }, { x: 0, r: 0 });
  assert.equal(register.matched, true);
});

test('the plates close in one movement, with one small overshoot each', () => {
  const register = createRegister();
  register.set(1, -1);
  const apart = () => Math.abs(register.at.x) + Math.abs(register.at.r);
  let previous = apart(), stalls = 0, overshoot = 0;
  for (let i = 0; i < 200 && !register.step(1000 / 60); i++) {
    if (apart() > .12 && i > 1 && previous - apart() < .003) stalls++;
    previous = apart();
    overshoot = Math.max(overshoot, -register.at.x, register.at.r);
  }
  assert.equal(stalls, 0, 'nothing waits its turn on the way in');
  assert.ok(overshoot > .01 && overshoot < .08);
});

test('the path is the same at any frame rate', () => {
  const [slow, fast] = [createRegister(), createRegister()];
  slow.set(1, -1); fast.set(1, -1);
  for (let i = 0; i < 6; i++) slow.step(40);
  for (let i = 0; i < 30; i++) fast.step(8);
  for (const axis of ['x', 'r']) assert.ok(Math.abs(slow.at[axis] - fast.at[axis]) < 1e-6);
});

test('pushes stay within their limit and interrupt the search from the current pose', () => {
  const register = createRegister();
  register.set(.6, 0); register.step(60);
  const x = register.at.x;
  register.push(.05, 0, .5);
  assert.ok(register.at.x <= .5 && register.at.x <= x + .05);
  register.push(9, -9, .5);
  assert.deepEqual({ ...register.at }, { x: .5, r: -.5 });
  settle(register);
});

test('scrolling rushes the match, and a long frame cannot overshoot it', () => {
  const register = createRegister();
  register.set(1, -1, 420); register.rush();
  assert.ok(settle(register) < 320);
  register.set(1, -1);
  assert.equal(register.step(5000), true);
  assert.equal(register.error, 0);
});
