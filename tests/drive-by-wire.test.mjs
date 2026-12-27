import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ALL_ALIVE, BUSES, FRONT, NODES, PI, REAR, outcome, relayer, route, wire } from "../src/scripts/demos/drive-by-wire/topology.js";
import { TIMEOUT_JITTER, TIMEOUT_MIN, createSim } from "../src/scripts/demos/drive-by-wire/sim.js";
import { benchCase, describe } from "../src/scripts/demos/drive-by-wire/words.js";

// The expected column of the lab's generated fault walk: wires out | state of the Pi, front
// and rear (n normal, e system error, i isolated) | buses each controller hears nothing on.
const WALK = `|nnn|
1A|nnn|1A
1B|nnn|1B
1A 1B|iee|1A 1B
2A|nnn|2A
1A 2A|nnn|1A 2A 3A
1B 2A|nnn|1B 2A
1A 1B 2A|iee|1A 1B 2A 3A
2B|nnn|2B
1A 2B|nnn|1A 2B
1B 2B|nnn|1B 2B 3B
1A 1B 2B|iee|1A 1B 2B 3B
2A 2B|eie|2A 2B
1A 2A 2B|eie|1A 2A 2B 3A
1B 2A 2B|eie|1B 2A 2B 3B
1A 1B 2A 2B|iii|1A 1B 2A 2B 3A 3B
3A|nnn|3A
1A 3A|nnn|1A 2A 3A
1B 3A|nnn|1B 3A
1A 1B 3A|iee|1A 1B 2A 3A
2A 3A|nnn|1A 2A 3A
1A 2A 3A|nnn|1A 2A 3A
1B 2A 3A|iee|1A 1B 2A 3A
1A 1B 2A 3A|iee|1A 1B 2A 3A
2B 3A|nnn|2B 3A
1A 2B 3A|eie|1A 2A 2B 3A
1B 2B 3A|eei|1B 2B 3A 3B
1A 1B 2B 3A|iii|1A 1B 2A 2B 3A 3B
2A 2B 3A|eie|1A 2A 2B 3A
1A 2A 2B 3A|eie|1A 2A 2B 3A
1B 2A 2B 3A|iii|1A 1B 2A 2B 3A 3B
1A 1B 2A 2B 3A|iii|1A 1B 2A 2B 3A 3B
3B|nnn|3B
1A 3B|nnn|1A 3B
1B 3B|nnn|1B 2B 3B
1A 1B 3B|iee|1A 1B 2B 3B
2A 3B|nnn|2A 3B
1A 2A 3B|eei|1A 2A 3A 3B
1B 2A 3B|eie|1B 2A 2B 3B
1A 1B 2A 3B|iii|1A 1B 2A 2B 3A 3B
2B 3B|nnn|1B 2B 3B
1A 2B 3B|iee|1A 1B 2B 3B
1B 2B 3B|nnn|1B 2B 3B
1A 1B 2B 3B|iee|1A 1B 2B 3B
2A 2B 3B|eie|1B 2A 2B 3B
1A 2A 2B 3B|iii|1A 1B 2A 2B 3A 3B
1B 2A 2B 3B|eie|1B 2A 2B 3B
1A 1B 2A 2B 3B|iii|1A 1B 2A 2B 3A 3B
3A 3B|eei|3A 3B
1A 3A 3B|eei|1A 2A 3A 3B
1B 3A 3B|eei|1B 2B 3A 3B
1A 1B 3A 3B|iii|1A 1B 2A 2B 3A 3B
2A 3A 3B|eei|1A 2A 3A 3B
1A 2A 3A 3B|eei|1A 2A 3A 3B
1B 2A 3A 3B|iii|1A 1B 2A 2B 3A 3B
1A 1B 2A 3A 3B|iii|1A 1B 2A 2B 3A 3B
2B 3A 3B|eei|1B 2B 3A 3B
1A 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B
1B 2B 3A 3B|eei|1B 2B 3A 3B
1A 1B 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B
2A 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B
1A 2A 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B
1B 2A 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B
1A 1B 2A 2B 3A 3B|iii|1A 1B 2A 2B 3A 3B`.split("\n").map((line) => {
  const [out, states, silent] = line.split("|");
  const names = (list) => list.split(" ").filter(Boolean);
  return {
    out,
    pulled: names(out).reduce((mask, name) => mask | wire(Number(name[0]), name[1] === "A" ? 0 : 1), 0),
    states: Object.fromEntries(NODES.map((node, i) => [node, { n: "normal", e: "error", i: "isolated" }[states[i]]])),
    silent: names(silent),
  };
});
const pullAll = (sim, mask) => { for (const node of NODES) for (const bus of BUSES) if (mask & wire(node, bus)) sim.toggleWire(node, bus); };
const statesOf = (sim) => Object.fromEntries(NODES.map((node) => [node, sim.nodes[node].state]));

test("the rules agree with all 64 combinations in the lab's fault walk", () => {
  assert.equal(new Set(WALK.map((row) => row.pulled)).size, 64);
  for (const row of WALK) {
    const result = outcome(row.pulled);
    assert.deepEqual(result.states, row.states, row.out);
    assert.deepEqual(result.silent.sort(), row.silent.toSorted(), row.out);
  }
});

test("the simulation reaches the same 64 results inside the 100 ms limit, and recovers inside 500 ms", () => {
  for (const [i, row] of WALK.entries()) {
    const sim = createSim({ seed: 91 + i * 17 });
    sim.advance(100 + i);
    pullAll(sim, row.pulled);
    sim.advance(100);
    assert.deepEqual(statesOf(sim), row.states, `${row.out} after 100 ms`);
    sim.advance(400);
    assert.ok(sim.settled(), `${row.out} settles`);
    pullAll(sim, row.pulled);
    sim.advance(500);
    assert.deepEqual(Object.values(statesOf(sim)), ["normal", "normal", "normal"], `${row.out} recovers`);
    assert.ok(sim.settled(), `${row.out} settles again`);
  }
});

test("nobody leaves normal when one wire changes between two working combinations", () => {
  const working = WALK.filter((row) => Object.values(row.states).every((state) => state === "normal"));
  for (const row of working) for (const node of NODES) for (const bus of BUSES) {
    const next = row.pulled ^ wire(node, bus);
    if (!working.some((other) => other.pulled === next)) continue;
    const sim = createSim({ seed: 7 + row.pulled });
    pullAll(sim, row.pulled);
    sim.advance(600);
    const { term } = sim.nodes[sim.leader()];
    sim.toggleWire(node, bus);
    for (let ms = 0; ms < 300; ms++) {
      sim.step();
      assert.ok(NODES.every((id) => sim.nodes[id].state === "normal"), `${row.out} then ${node}${bus} at ${ms} ms`);
    }
    assert.equal(sim.nodes[sim.leader()].term, term, "no election");
  }
});

test("routing: a shared bus is direct, otherwise the lowest-numbered controller on both buses relays", () => {
  const split = wire(FRONT, 1) | wire(REAR, 0);
  assert.deepEqual(route(0, ALL_ALIVE, FRONT, REAR), { bus: 0, relay: 0 });
  assert.deepEqual(route(wire(REAR, 0), ALL_ALIVE, FRONT, REAR), { bus: 1, relay: 0 });
  assert.deepEqual(route(split, ALL_ALIVE, FRONT, REAR), { bus: 0, relay: PI });
  assert.equal(relayer(split, ALL_ALIVE, FRONT, 0), PI);
  assert.equal(relayer(split, ALL_ALIVE, PI, 0), 0, "a sender on both buses needs no relay");
  assert.equal(route(split, { ...ALL_ALIVE, [PI]: false }, FRONT, REAR), null);
});

test("the page's counts: any one wire, and 12 of the 15 pairs", () => {
  const drives = (count) => WALK.filter((row) => row.out.split(" ").filter(Boolean).length === count).map((row) => Object.values(outcome(row.pulled).states).every((state) => state === "normal"));
  assert.ok(drives(1).length === 6 && drives(1).every(Boolean));
  assert.deepEqual([drives(2).length, drives(2).filter(Boolean).length], [15, 12]);
  assert.equal(drives(3).filter(Boolean).length, 2);
});

test("either STM32 can take over from the Pi, after the configured wait", () => {
  const wins = { [FRONT]: 0, [REAR]: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const sim = createSim({ seed: seed * 7919 });
    sim.advance(300 + seed);
    sim.setPi(false);
    sim.advance(400);
    wins[sim.leader()]++;
    assert.equal(sim.nodes[sim.leader()].term, 2);
    assert.ok(sim.takeover.after >= TIMEOUT_MIN && sim.takeover.after <= TIMEOUT_MIN + TIMEOUT_JITTER + 25, String(sim.takeover.after));
    assert.ok(sim.settled());
  }
  assert.ok(wins[FRONT] > 60 && wins[REAR] > 60, JSON.stringify(wins));
});

test("after an outage the lamps go to 4 Hz together, and the Pi comes back as a follower", () => {
  const sim = createSim({ seed: 5 });
  sim.advance(400);
  sim.setPi(false);
  sim.advance(1500);
  assert.equal(sim.lampMode(FRONT), "failure");
  assert.equal(sim.lampMode(REAR), "failure");
  const leader = sim.leader();
  const missed = sim.nodes[leader].log - sim.nodes[PI].log;
  assert.ok(missed > 0);
  sim.setPi(true);
  sim.advance(500);
  assert.equal(sim.leader(), leader);
  assert.equal(sim.nodes[PI].role, "follower");
  assert.equal(sim.nodes[PI].log, sim.nodes[leader].log);
  assert.equal(sim.lampMode(FRONT), "off");
  assert.equal(benchCase({ ...sim, pulled: sim.pulled, alive: sim.alive, leader, recovered: sim.recovered }), "restart");
});

test("a cut-off follower changes nothing, a cut-off leader is replaced exactly once", () => {
  for (const [node, term] of [[REAR, 1], [PI, 2]]) {
    const sim = createSim({ seed: 12 });
    sim.advance(200);
    for (const bus of BUSES) sim.toggleWire(node, bus);
    sim.advance(2000);
    for (const bus of BUSES) sim.toggleWire(node, bus);
    sim.advance(500);
    assert.equal(sim.nodes[sim.leader()].term, term);
    assert.ok(NODES.every((id) => sim.nodes[id].term === term));
    assert.equal(NODES.filter((id) => sim.nodes[id].role === "leader").length, 1);
  }
});

test("a quoted takeover time counts from the last reference anybody received", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const sim = createSim({ seed: seed * 101 });
    sim.advance(200 + seed);
    for (const bus of BUSES) sim.toggleWire(PI, bus);
    sim.advance(500);
    assert.ok(sim.takeover.after >= TIMEOUT_MIN && sim.takeover.after < 150, String(sim.takeover.after));
  }
});

test("stopping the only bridge leaves nobody in charge", () => {
  const sim = createSim({ seed: 3, leader: FRONT });
  sim.toggleWire(FRONT, 1);
  sim.toggleWire(REAR, 0);
  sim.advance(500);
  assert.equal(sim.leader(), FRONT);
  sim.setPi(false);
  sim.advance(1000);
  assert.equal(sim.leader(), 0);
  assert.ok(sim.settled());
  assert.match(describe({ pulled: sim.pulled, alive: sim.alive, leader: 0 }).headline, /Nobody leads/);
});

test("random presses never leave the model stuck", () => {
  const sim = createSim({ seed: 77 });
  let state = 1;
  const next = (limit) => { state = (state * 48271) % 2147483647; return state % limit; };
  for (let i = 0; i < 600; i++) {
    if (next(7) === 6) sim.setPi(!sim.alive[PI]);
    else sim.toggleWire(NODES[next(3)], next(2));
    sim.advance(next(120));
    if (i % 5) continue;
    sim.advance(700);
    assert.ok(sim.settled(), `press ${i}, wires ${sim.pulled}, Pi ${sim.alive[PI]}`);
    const facts = { pulled: sim.pulled, alive: sim.alive, leader: sim.leader(), takeover: sim.takeover, recovered: sim.recovered };
    assert.doesNotMatch(JSON.stringify(describe(facts)), /undefined|NaN|null/);
    if (sim.takeover?.after) assert.ok(sim.takeover.after >= TIMEOUT_MIN, `took over after ${sim.takeover.after} ms`);
  }
});

test("the page keeps its anchors, its chapter index and its honest board note", async () => {
  const page = await readFile(new URL("../src/pages/project-drive-by-wire.astro", import.meta.url), "utf8");
  const chapters = await readFile(new URL("../src/data/chapters/drive-by-wire.ts", import.meta.url), "utf8");
  for (const [, id] of chapters.matchAll(/id: "([^"]+)"/g)) assert.ok(page.includes(`<ProjectSection id="${id}"`), id);
  assert.match(page, /id="scope-capture"/);
  assert.match(page, /finished car runs on this board/);
  assert.match(page, /oscilloscope results above are from the lab kit/);
  assert.doesNotMatch(page, /demo-vehicle/);
});
