import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { CrawlProgress } from '../src/progress';
import { ScrapedCourse } from '../src/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-'));
const termDir = path.join(folder, '202702');
const subjectFile = path.join(termDir, 'subjects', 'CS.json');

const courses: ScrapedCourse[] = [
  {
    subject: 'CS',
    number: '225',
    title: 'Data Structures',
    description: null,
    creditHours: 4,
    sections: []
  }
];

/** What the next run finds */
const resume = (): CrawlProgress => new CrawlProgress(termDir);

beforeEach(() => {
  fs.rmSync(termDir, { recursive: true, force: true });
  const progress = resume();
  progress.saveSubjects(['CS', 'MATH']);
  progress.saveCourses('CS', courses);
});

after(() => fs.rmSync(folder, { recursive: true, force: true }));

test('a new run only has to scrape the missing subjects', () => {
  assert.deepEqual(resume().getSubjects(), ['CS', 'MATH']);
  assert.deepEqual(resume().getCourses('CS'), courses);
  assert.equal(resume().getCourses('MATH'), null);
});

test('scrapes a subject again if its file was cut off', () => {
  fs.truncateSync(subjectFile, 20);
  assert.equal(resume().getCourses('CS'), null);
});

test('scrapes a subject again if its file has an old format', () => {
  fs.writeFileSync(
    subjectFile,
    JSON.stringify({ scrapedAt: Date.now(), courses: { 'CS 225': [] } })
  );
  assert.equal(resume().getCourses('CS'), null);
});

test('starts over if the progress file is damaged', () => {
  fs.truncateSync(path.join(termDir, 'progress.json'), 20);
  assert.deepEqual(resume().getSubjects(), []);
});

test('starts over after 5 days', t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 6 * DAY_MS);
  assert.deepEqual(resume().getSubjects(), []);
  assert.equal(resume().getCourses('CS'), null);
});

test('ignores files from before a restart, even if they come back', t => {
  const oldFile = fs.readFileSync(subjectFile);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 1000);
  resume().restart();
  fs.writeFileSync(subjectFile, oldFile);
  assert.deepEqual(resume().getSubjects(), []);
  assert.equal(resume().getCourses('CS'), null);
});

test('removes its files at the end', () => {
  resume().remove();
  assert.equal(fs.existsSync(termDir), false);
});
