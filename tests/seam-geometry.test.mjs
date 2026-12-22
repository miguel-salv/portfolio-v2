import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeHomeItem } from '../src/scripts/header-selection.js';
import { portraitOpening, starCover, starOpening, starPath, wallOpening } from '../src/scripts/seam-geometry.js';

const sizes = [[901, 583], [1440, 843], [2560, 1383], [1000, 1300]];
const numbers = text => text.match(/-?\d+(\.\d+)?/g).map(Number);
// Even-odd point test against the star's drawn outline.
function inside(path, x, y) {
  const n = numbers(path), points = [];
  for (let i = 0; i < n.length; i += 2) points.push([n[i], n[i + 1]]);
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

test('the star clears every corner before its clip is removed, at any rotation', () => {
  for (const [width, height] of sizes) {
    const last = starOpening(.995, width, height);
    for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      assert.ok(inside(starPath(last.place.x, last.place.y, last.stage, last.turn), x, y), `${width}x${height} ${x},${y}`);
    }
    const cover = starCover(width / 2, height * .56, width, height);
    for (let turn = 0; turn < 1.3; turn += .1) assert.ok(inside(starPath(width / 2, height * .56, cover, turn), 0, 0));
  }
});

test('the star stays nested and never shrinks as it opens', () => {
  let before = 0;
  for (let p = .28; p <= .88; p += .02) {
    const { gold, pink, stage } = starOpening(p, 1440, 843);
    assert.ok(gold >= pink && pink >= stage);
    assert.ok(gold >= before); before = gold;
  }
});

const frame = { x: 52, y: 115, size: 320 }, title = { x: 534, y: 115, width: 160, height: 41, size: 34 };

test('the photo waits clear of the skills between the cards and rests exactly in its frame', () => {
  for (const [width, height] of sizes) {
    const first = portraitOpening(.1, width, frame, title, 420, 545);
    const side = frame.size * first.photo.scale, top = frame.y + first.photo.y;
    assert.ok(side <= frame.size * 1.3 + 1e-9 && top >= 0 && top + side <= 545, `${width}x${height}`);
    assert.ok(Math.abs(frame.x + first.photo.x + side / 2 - width / 2) < 1e-6);
    const rest = portraitOpening(1, width, frame, title, 420, 545);
    for (const pose of [rest.photo, rest.title]) {
      assert.ok(Math.abs(pose.x) < 1e-6 && Math.abs(pose.y) < 1e-6);
      assert.ok(Math.abs(pose.scale - 1) < 1e-9);
    }
    assert.equal(rest.title.hidden, 0);
    assert.equal(rest.line, title.y + title.height);
    assert.equal(rest.door, width / 2);
  }
});

test('the name starts behind the photo and uncovers the bio as it draws back', () => {
  for (const [width, height] of sizes) {
    const start = portraitOpening(.29, width, frame, title, 420, 545).title;
    assert.ok(start.hidden >= title.width - 1e-6, `${width}x${height}`);
    assert.equal(portraitOpening(.64, width, frame, title, 420, 545).title.hidden, 0);
  }
  // The name's lower edge never crosses a line it has already uncovered.
  for (let p = .5; p <= 1; p += .02) {
    const { title: pose, line } = portraitOpening(p, 1440, frame, title, 420, 545);
    assert.ok(title.y + pose.y + title.height * pose.scale <= line + 1e-6, `at ${p}`);
  }
  assert.equal(portraitOpening(.6, 1440, frame, title, 420, 545).line, 420);
});

test('the wall waits, only rises, and rests with every hold tight', () => {
  for (const [, height] of sizes) {
    assert.equal(wallOpening(.08, height).drop, height);
    let before = wallOpening(0, height);
    assert.equal(before.drop, height);
    for (let p = .02; p < 1; p += .02) {
      const now = wallOpening(p, height);
      assert.ok(now.drop <= before.drop && now.turns.every((turn, i) => turn >= before.turns[i] && turn <= 0), `at ${p}`);
      before = now;
    }
    const last = wallOpening(1, height);
    assert.equal(last.drop, 0);
    assert.ok(last.turns.every(turn => Math.abs(turn) === 0));
  }
});

test('an opening section owns the header marker over the one it covers', () => {
  const view = { height: 900, scrollY: 6500, scrollHeight: 10454 };
  const under = { item: 'projects', top: -1500, bottom: 1600 };
  assert.equal(activeHomeItem([under, { item: 'about', top: 400, bottom: 2000 }], view), 'projects');
  assert.equal(activeHomeItem([under, { item: 'about', top: 100, bottom: 2000 }], view), 'about');
});
