import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoFrame } from '../src/scripts/photo-motion.js';

const bitmap = { width: 800, height: 400 };
const square = { left: 10, top: 20, width: 200, height: 200 };

test('inspection opens the cropped sides without stretching a landscape photo', () => {
  assert.deepEqual(photoFrame(bitmap, square, 'cover'), {
    transform: 'translate(-90px, 20px) scale(0.5)', clipPath: 'inset(0px 200px 0px 200px)'
  });
  assert.deepEqual(photoFrame(bitmap, square, 'contain'), {
    transform: 'translate(10px, 70px) scale(0.25)', clipPath: 'inset(0px 0px 0px 0px)'
  });
});

test('return respects an off-center crop on a portrait photo', () => {
  assert.deepEqual(photoFrame({ width: 400, height: 800 }, square, 'cover', '50% 75%'), {
    transform: 'translate(10px, -130px) scale(0.5)', clipPath: 'inset(300px 0px 100px 0px)'
  });
});
