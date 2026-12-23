import { test } from 'node:test';
import assert from 'node:assert/strict';
import { platesAt } from '../src/scripts/tune-ink.js';
import { SWEET_M1_DEG, SWEET_M2_DEG } from '../src/scripts/demos/impedance-matcher/matcher.js';

test('the plates agree exactly where the modeled controller settles', () => {
  for (const by of [-2, 0, 2]) assert.deepEqual(platesAt({ m1: SWEET_M1_DEG + by, m2: SWEET_M2_DEG - by }), { x: 0, r: 0 });
});

test('each capacitor moves its own plate, both ways and never past the frame', () => {
  const left = platesAt({ m1: 0, m2: SWEET_M2_DEG }), right = platesAt({ m1: 180, m2: SWEET_M2_DEG });
  assert.ok(left.x < 0 && right.x > 0 && !left.r && !right.r);
  const turned = platesAt({ m1: SWEET_M1_DEG, m2: 0 });
  assert.ok(!turned.x && turned.r < 0);
  for (const m1 of [0, 90, 180]) for (const m2 of [0, 90, 180]) {
    const { x, r } = platesAt({ m1, m2 });
    assert.ok(Math.abs(x) <= 1 && Math.abs(r) <= 1);
  }
});
