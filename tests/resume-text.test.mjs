import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { education, experience, resumeProjects, skills } from '../src/data/resume.ts';

const vendor = '../src/vendor/pdfjs-4.10.38/';
const tight = text => text.replace(/\s+/g, '');

test('the phone resume says exactly what the PDF says', async () => {
  const pdfjs = await import(`${vendor}pdf.min.mjs`);
  globalThis.pdfjsWorker = await import(`${vendor}pdf.worker.min.mjs`);
  const data = new Uint8Array(readFileSync(new URL('../public/resume/miguel-salvacion-resume.pdf', import.meta.url)));
  const pdf = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  let left = '';
  for (let number = 1; number <= pdf.numPages; number++) {
    const { items } = await (await pdf.getPage(number)).getTextContent();
    left += tight(items.map(item => item.str).join(''));
  }
  await pdf.destroy();

  // Take every line of the phone version out of the PDF, in order of appearance.
  const take = line => {
    const at = left.indexOf(tight(line));
    assert.notEqual(at, -1, `The PDF doesn't say: ${line}`);
    left = left.slice(0, at) + left.slice(at + tight(line).length);
  };
  for (const entry of [...experience, ...resumeProjects]) {
    entry.points.forEach(point => take(`•${point}`));
    take(`${entry.title} | ${entry.focus} ${entry.dates}`);
    if (entry.place) take(`${entry.place} ${entry.location}`);
  }
  for (const [name, list] of skills) take(`${name}: ${list}`);
  take(`${education.school} ${education.location}`);
  take(`${education.degree} ${education.dates}`);
  take(`Leadership: ${education.leadership}`);

  // Only the name, the links and the headings are left.
  assert.equal(left, tight('Miguel Salvacion msalvacion@cmu.edu | miguelsalv.com | linkedin.com/in/msalvacion | github.com/miguel-salv Education Technical Skills Work Experience Projects'));
});
