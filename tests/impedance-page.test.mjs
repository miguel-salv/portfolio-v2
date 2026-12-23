import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as model from '../src/scripts/demos/matcher-tune/model.js';
import { overviewChart } from '../src/scripts/demos/matcher-log/chart.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('src/scripts/demos/matcher-log/data.json'));
const page = await read('src/pages/project-impedance.astro');

const settle = tuner => {
  let moves = 0;
  tuner.handOver();
  while (tuner.move()) assert.ok(++moves < 200, 'the controller never stopped');
  return moves;
};

test('the rule predicts the motor moves in the chamber log', () => {
  const step = 1 / (63.66197 * 32); // that build counted 32 microsteps
  let predicted = 0;
  for (const { samples } of data.events) {
    const slopes = [null, null];
    samples.slice(1).forEach((after, i) => {
      const before = samples[i];
      for (const motor of [0, 1]) {
        const travel = after[2 + motor] - before[2 + motor];
        if (!travel) continue;
        if (slopes[motor] !== null) {
          predicted++;
          const expected = model.nextStep(slopes[motor], before[2 + motor], 32);
          assert.ok(Math.abs(expected - travel) < step * 1.2, `${before[0]} ms, motor ${motor + 1}: ${expected} against ${travel}`);
        }
        slopes[motor] = model.slopeFrom(before[1], after[1], travel);
      }
    });
  }
  assert.equal(predicted, 50);
});

test('numbers quoted on the page match the log excerpt', () => {
  const [first, second] = data.events;
  assert.deepEqual([first.recoveryMs, second.recoveryMs], [987, 1452]);
  for (const event of data.events) {
    const at = ms => event.samples.find(sample => sample[0] === ms)[1];
    assert.ok(at(0) > model.EXIT && at(event.recoveryMs) < model.ENTER);
    assert.equal(event.samples.filter(([ms]) => ms >= 0 && ms < event.recoveryMs).length, event.readings);
  }
  assert.equal(Math.round((second.minute - first.minute) * 60), 17);
  assert.equal(data.rest.minutes, 42);
  assert.equal(Math.round(data.rest.minutesOver), 28);
  assert.ok(data.rest.high < model.EXIT);
  assert.equal(data.unlit.negativeFlaggedMatched, 2140);
  assert.equal(data.unlit.negative, 2140);
  assert.equal(data.lit.firstMatchSeconds, 16.5);
  assert.equal(data.lit.endMinute.toFixed(1), '61.6');
  assert.match(page, /42 minutes/);
  assert.doesNotMatch(page, /~5&nbsp;s|~60&nbsp;min|two-layer/);
});

test('thresholds hold the last answer between 1.2 and 1.4, and the guard rejects noise', () => {
  assert.equal(model.latch(true, 1.3), true);
  assert.equal(model.latch(false, 1.3), false);
  assert.equal(model.latch(true, 1.41), false);
  assert.equal(model.latch(false, 1.19), true);
  assert.equal(model.vswrFromSense(0.01, 0.02), 99);
  assert.equal(model.vswrFromSense(1, 1), 99);
  assert.ok(Math.abs(model.vswrFromSense(1, 0.1) - 1.1 / 0.9) < 1e-12);
  assert.equal((model.reflectedShare(1.2) * 100).toFixed(1), '0.8');
  assert.equal((model.reflectedShare(1.4) * 100).toFixed(1), '2.8');
});

test('the opening run stops at good enough, not at the perfect match', () => {
  const tuner = model.createTuner();
  assert.ok(tuner.vswr > 2.5 && !tuner.matched);
  assert.ok(settle(tuner) > 10);
  assert.ok(tuner.vswr < model.ENTER && tuner.vswr > 1.1);
  assert.equal(tuner.move(), null);
});

test('a small drift under 1.4 moves nothing; past 1.4 the controller recovers', () => {
  const tuner = model.createTuner();
  settle(tuner);
  const parked = [...tuner.angles];
  const drift = () => { tuner.best = tuner.best.map((best, axis) => best + Math.sign(best - parked[axis]) * 0.01); tuner.measure(); };
  while (tuner.vswr <= model.ENTER) drift();
  assert.ok(tuner.vswr > model.ENTER && tuner.vswr < model.EXIT);
  assert.equal(settle(tuner), 0);
  assert.deepEqual(tuner.angles, parked);
  while (tuner.vswr <= model.EXIT) drift();
  assert.ok(settle(tuner) > 0 && tuner.vswr < model.ENTER);
});

test('the controller matches from anywhere and never leaves its travel', () => {
  for (let spot = 0; spot < 5; spot++) for (let a = 0; a <= 180; a += 15) for (let b = 0; b <= 180; b += 15) {
    const tuner = model.createTuner();
    for (let i = 0; i < spot; i++) tuner.best = tuner.bigChange();
    tuner.turnTo(0, model.toRad(a));
    tuner.turnTo(1, model.toRad(b));
    tuner.matched = false;
    settle(tuner);
    assert.ok(tuner.matched && tuner.vswr < model.EXIT);
    assert.ok(tuner.angles.every(angle => angle >= 0 && angle <= Math.PI));
  }
});

test('contours lie on the surface they describe', () => {
  const best = [1, 1.5];
  for (const level of [1.2, 1.4, 3]) {
    const { long, short, turn } = model.contour(level), t = model.toRad(turn);
    for (const [along, across] of [[long, 0], [0, short]]) {
      const angles = [best[0] + along * Math.cos(t) - across * Math.sin(t), best[1] + along * Math.sin(t) + across * Math.cos(t)];
      assert.ok(Math.abs(model.plasmaVswr(angles, best) - level) < 1e-9);
    }
  }
});

test('the log chart is complete', () => {
  assert.doesNotMatch(overviewChart(data, { width: 350, height: 280 }), /NaN|undefined/);
});

test('the index matches the page sections', async () => {
  const chapters = [...(await read('src/data/chapters/impedance.ts')).matchAll(/id: "([^"]+)", title: "([^"]+)"/g)].map(match => match.slice(1));
  const sections = [...page.matchAll(/<ProjectSection id="([^"]+)" title="([^"]+)"/g)].map(match => match.slice(1));
  assert.deepEqual(chapters, sections);
});

test('a point on the tuning map turns back into the angles drawn there', async () => {
  const { anglesAt, place } = await import('../src/scripts/demos/matcher-tune/map.js');
  const [x, y] = place([model.toRad(80), model.toRad(125)], 360);
  assert.deepEqual(anglesAt(x, y, 360).map(angle => Math.round(model.toDeg(angle))), [80, 125]);
  assert.deepEqual(anglesAt(-50, -50, 360).map(angle => Math.round(model.toDeg(angle))), [30, 150]);
});
