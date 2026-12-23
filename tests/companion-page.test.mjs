import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/pages/project-companion.astro');

test('the section index matches the page', async () => {
  const chapters = [...read('../src/data/chapters/companion.ts').matchAll(/id: "([^"]+)", title: "([^"]+)"/g)].map((m) => [m[1], m[2]]);
  const sections = [...page.matchAll(/<ProjectSection id="([^"]+)" title="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(chapters, sections);
});

test('the page leaves out claims the firmware does not support, and anything private', () => {
  assert.doesNotMatch(page, /24\/7|40-ohm|tying up|main\.ino|SSID|api\.openweathermap/i);
});
