import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeHomeItem } from '../src/scripts/header-selection.js';
import { doorAt } from '../src/scripts/seam-geometry.js';

test('the Kirby cards rest, then only part, and clear the window exactly', () => {
  for (const width of [901, 1440, 2560]) {
    assert.equal(doorAt(0, width), 0);
    assert.equal(doorAt(.1, width), 0);
    let before = 0;
    for (let p = .1; p <= 1; p += .02) {
      const door = doorAt(p, width);
      assert.ok(door >= before && door <= width / 2, `at ${p}`);
      before = door;
    }
    assert.equal(doorAt(1, width), width / 2);
  }
});

test('an opening section owns the header marker over the one it covers', () => {
  const view = { height: 900, scrollY: 6500, scrollHeight: 10454 };
  const under = { item: 'projects', top: -1500, bottom: 1600 };
  assert.equal(activeHomeItem([under, { item: 'about', top: 400, bottom: 2000 }], view), 'projects');
  assert.equal(activeHomeItem([under, { item: 'about', top: 100, bottom: 2000 }], view), 'about');
});
