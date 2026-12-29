import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const page = await readFile(new URL("../src/pages/project-robot.astro", import.meta.url), "utf8");
const chapters = await readFile(new URL("../src/data/chapters/robot.ts", import.meta.url), "utf8");

test("the section index matches the page", () => {
  const listed = [...chapters.matchAll(/id: "([^"]+)", title: "([^"]+)"/g)].map(([, id, title]) => `${id}|${title}`);
  const sections = [...page.matchAll(/<ProjectSection id="([^"]+)" title="([^"]+)"/g)].map(([, id, title]) => `${id}|${title}`);
  assert.deepEqual(listed, sections);
});
