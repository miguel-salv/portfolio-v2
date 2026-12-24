import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { GAP_US, nearestPose, played, POSES, slowTime } from '../src/scripts/slow-time.js';

const play = (step = 5) => Array.from({ length: 12000 / step }, (_, i) => ({ ms: i * step, ...slowTime(i * step) }));

test('it starts in the dark, then both lamps flash together at their normal rate', () => {
  assert.deepEqual(slowTime(0), { beat: 'together', front: 0, rear: 0, time: null });
  let flashes = 0, last = 0;
  for (const { beat, front, rear } of play()) {
    if (beat !== 'together') break;
    assert.equal(front, rear);
    if (front && !last) flashes++;
    last = front;
  }
  assert.equal(flashes, 5);
});

test('slowed, the front lamp leads the rear by the measured gap', () => {
  const slowed = play().filter(state => state.time !== null);
  slowed.reduce((before, state) => {
    assert.ok(state.time >= before.time, 'the clock never runs backwards');
    assert.ok(state.time <= GAP_US && state.rear <= state.front);
    return state;
  });
  assert.equal(slowed.at(-1).time, GAP_US);
  const front = slowed.find(state => state.front === 1).ms, rear = slowed.find(state => state.rear === 1).ms;
  assert.ok(rear - front > 2500 && rear - front < 3500, 'long enough to notice the wait');
});

test('every caption stays up long enough to read, and it rests on the reading', () => {
  const shown = {};
  for (const { ms, beat } of play()) (shown[beat] ??= [ms, ms])[1] = ms;
  assert.deepEqual(Object.keys(shown), ['together', 'slow', 'front', 'later', 'scope']);
  for (const beat of ['together', 'front', 'later']) assert.ok(shown[beat][1] - shown[beat][0] >= 2700, beat);
  assert.ok(shown.scope[0] < 10000);
  assert.equal(slowTime(1e7).beat, 'scope');
});

test('the progress marks fill one at a time and change with the captions', () => {
  const captions = { together: 0, slow: 0, front: 1, later: 2, scope: 3 };
  for (const { ms, beat } of play(20)) {
    const marks = played(ms), current = captions[beat];
    assert.ok(marks.slice(0, current).every(mark => mark === 1), `${beat} at ${ms}`);
    assert.ok(marks.slice(current + 1).every(mark => mark === 0), `${beat} at ${ms}`);
  }
  assert.deepEqual(played(1e6), [1, 1, 1, 1]);
});

test('the dark car matches the film, within a few frames of any pose', () => {
  const FRAMES = 118, FPS = 24;
  assert.equal(nearestPose(0), 1);
  assert.equal(nearestPose((FRAMES - 1) / FPS), FRAMES);
  for (let frame = 1; frame <= FRAMES; frame += 1) {
    const pose = nearestPose((frame - 1) / FPS);
    // The car turns fastest near the end, so the poses sit closer together there.
    assert.ok(Math.abs(pose - frame) <= (frame > 92 && frame < 111 ? 3 : 6), `frame ${frame} shows ${pose}`);
  }
});

test('every pose has its three light pictures', () => {
  for (const pose of POSES) for (const light of ['ambient', 'front', 'rear']) {
    const file = `drive-by-wire-lamps-${String(pose).padStart(3, '0')}-${light}.webp`;
    assert.ok(existsSync(new URL(`../public/assets/stories/moments/catalogue/${file}`, import.meta.url)), file);
  }
});

test('the page and the render script list the same poses', () => {
  const script = readFileSync(new URL('../reel/render_drive_by_wire_lamps.py', import.meta.url), 'utf8');
  assert.deepEqual(script.match(/^POSES = \((.*)\)$/m)[1].split(',').map(Number), POSES);
});
