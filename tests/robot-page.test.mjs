import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { COMMANDS, MISSES, OPENING, applyFlips, check, decode, evaluate, frame, hex, phrase, resultText, waitingText } from "../src/scripts/demos/robot-link/link.js";
import { VIEW, poseAt } from "../src/scripts/demos/robot-link/scene.js";
import { panelMarkup } from "../src/scripts/demos/robot-link/view.js";

const page = await readFile(new URL("../src/pages/project-robot.astro", import.meta.url), "utf8");
const chapters = await readFile(new URL("../src/data/chapters/robot.ts", import.meta.url), "utf8");
const commands = Object.keys(COMMANDS);

// Every way to flip one or two of the message's 32 bits.
const single = Array.from({ length: 32 }, (_, i) => [0, 1, 2, 3].map((b) => (b === i >> 3 ? 1 << (i & 7) : 0)));
const pairs = single.flatMap((a, i) => single.slice(i + 1).map((b) => a.map((byte, n) => byte ^ b[n])));

test("the XOR rule reproduces all four messages in the project's table", () => {
  const shown = commands.map((id) => frame(id).map(hex).join(" "));
  assert.deepEqual(shown, ["AA 01 0E A5", "AA 02 0C A4", "AA 03 01 A8", "AA 00 00 AA"]);
});

test("clean messages do what was asked", () => {
  assert.deepEqual(commands.map((command) => phrase(evaluate({ command, flips: [0, 0, 0, 0] }).action)), ["turn 14°", "drive 12 in", "close arm", "stop"]);
});

test("every single flipped bit is refused, and nothing moves", () => {
  for (const command of commands) for (const flips of single) {
    const result = evaluate({ command, flips });
    assert.equal(result.outcome, "refused");
    assert.equal(result.action, null);
  }
});

test("24 of the 496 double errors pass the check, as the page says", () => {
  assert.equal(pairs.length, 496);
  for (const command of commands) assert.equal(pairs.filter((flips) => check(applyFlips(frame(command), flips)).ok).length, 24);
  assert.match(page, /of the 496 ways to flip two bits, 24 get through/);
});

test("an 8-bit CRC catches all 496", () => {
  const crc = (bytes) => bytes.reduce((sum, byte) => {
    let c = sum ^ byte;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : c << 1;
    return c;
  }, 0);
  for (const command of commands) {
    const body = frame(command).slice(0, 3), message = [...body, crc(body)];
    assert.ok(pairs.every((flips) => { const got = applyFlips(message, flips); return crc(got.slice(0, 3)) !== got[3]; }));
  }
});

test("each prepared miss is two flips that send the robot somewhere else", () => {
  const reads = commands.map((command) => {
    const result = evaluate({ command, flips: MISSES[command] });
    assert.equal(result.flipped, 2);
    assert.equal(result.outcome, "missed");
    return phrase(result.action);
  });
  assert.deepEqual(reads, ["turn 78°", "drive 140 in", "drive 1 in", "drive 2 in"]);
});

test("a message that passes but isn't in the table does nothing", () => {
  const result = evaluate({ command: "arm", flips: [0, 0x04, 0x04, 0] });
  assert.equal(result.outcome, "unknown");
  assert.equal(result.action, null);
});

test("a damaged start byte is refused even when the sum still works", () => {
  const result = evaluate({ command: "drive", flips: [0x01, 0, 0, 0x01] });
  assert.equal(result.check.odd, 0);
  assert.equal(result.outcome, "refused");
  assert.match(resultText(result).text, /start byte is wrong/);
});

test("the opening message has one bad bit and is about to be refused", () => {
  const result = evaluate(OPENING);
  assert.equal(result.outcome, "refused");
  assert.match(waitingText(result), /drive 140 in/);
  assert.match(resultText(result).text, /One column is odd/);
});

test("robot poses follow the action, and 140 inches leaves the drawing", () => {
  assert.deepEqual(poseAt("drive", null, 1), poseAt("drive", decode(frame("drive")), 0));
  const near = poseAt("drive", { kind: "drive", value: 12 }, 1), far = poseAt("drive", { kind: "drive", value: 140 }, 1);
  assert.ok(near.x + 68 - near.bottle.x < 1e-9, "12 in ends with the bottle between the fingers");
  assert.ok(far.x > VIEW.width + 50);
  assert.equal(poseAt("arm", { kind: "arm", value: 1 }, 1).grip, 1);
  assert.equal(poseAt("turn", { kind: "turn", value: 14 }, 1).heading, 14);
});

test("the static version shows the finished result without dead controls", () => {
  const still = panelMarkup(OPENING, { interactive: false }), live = panelMarkup(OPENING, { interactive: true });
  assert.ok(!still.includes("<button"));
  assert.match(still, /Refused\./);
  assert.equal(live.match(/data-byte=/g).length, 32);
  assert.equal(live.match(/demo-button--primary/g).length, 1);
  assert.equal(live.match(/tabindex="0"/g).length, 1);
});

test("the section index matches the page", () => {
  const listed = [...chapters.matchAll(/id: "([^"]+)", title: "([^"]+)"/g)].map(([, id, title]) => `${id}|${title}`);
  const sections = [...page.matchAll(/<ProjectSection id="([^"]+)" title="([^"]+)"/g)].map(([, id, title]) => `${id}|${title}`);
  assert.deepEqual(listed, sections);
});
