import test from 'node:test';
import assert from 'node:assert/strict';
import { REST, END, up, rest, crossing } from '../src/scripts/hero-path.js';
import { MAPS, TALL, MOODS, glance } from '../src/scripts/hero-face.js';

// Real windows, as hero.css lays them out, with the matcher section one window below.
const windows = [[1440, 900], [1364, 990], [1440, 790], [1920, 960], [2560, 1080], [1101, 1300], [1101, 760]].map(([w, h]) => {
  const unit = Math.max(w / 2720, Math.min(w / 1440, (h - 65) / 850));
  const low = -160 * unit + Math.min(150 * unit, Math.max(0, (h - 900 * unit) * .15));
  const top = 1060 - (h - low) / unit; // the first line of the picture in view
  const from = REST[1] - top, to = h * .47 / unit, size = 837.65, total = (h - 57) / unit;
  const at = s => { const k = 1 - (1 - Math.min(1, s / total)) ** 3, pose = from + (to - from) * k; return pose + crossing(s, { pose, size, top, total, header: 57 / unit }).shift; };
  return { name: `${w}x${h}`, from, to, total, at };
});

test('the matcher starts on the bench and ends in its section', () => {
  assert.equal(up(0), 0);
  assert.deepEqual(rest(0), REST);
  assert.ok(Math.abs(up(END)) < .01);
  for (const w of windows) {
    assert.ok(Math.abs(w.at(0) - w.from) < .01, w.name);
    assert.ok(Math.abs(w.at(w.total) - w.to) < .01, w.name);
  }
});

test('its path past the headline has no jumps and never races the page', () => {
  for (const w of windows) {
    let last = w.at(0), speed = 0;
    for (let s = 1; s <= w.total; s++) {
      const y = w.at(s), v = y - last;
      assert.ok(Math.abs(v) < 3, `${w.name} moves ${v.toFixed(2)} in one step at ${s}`);
      if (s > 125) assert.ok(Math.abs(v - speed) < .35, `${w.name} changes speed by ${(v - speed).toFixed(2)} at ${s}`);
      last = y; speed = v;
    }
  }
});

test('every pose of the display has a face map, and faces stay on it', () => {
  assert.equal(MAPS.length, 11);
  for (const map of [...MAPS, TALL]) assert.ok(map.length === 6 && map.every(Number.isFinite));
  assert.ok(MOODS.wink && MOODS.oh && MOODS.sad && MOODS.blink);
  assert.notDeepEqual(glance(-1, 0), glance(1, 0));
});
