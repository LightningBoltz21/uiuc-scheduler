import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { ScrapedCourse, ScrapedMeeting } from '../src/types';
import { buildTermData, writeIndex } from '../src/writer';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'writer-'));
after(() => fs.rmSync(folder, { recursive: true, force: true }));

const course = (number: string, times: [number, number][]): ScrapedCourse => ({
  subject: 'CS',
  number,
  title: `Course ${number}`,
  description: null,
  creditHours: 3,
  sections: [
    {
      crn: `1${number}`,
      sectionId: 'A',
      scheduleType: 'Lecture',
      creditHours: null,
      attributes: [],
      title: null,
      dateRange: null,
      meetings: times.map(
        ([startTime, endTime]): ScrapedMeeting => ({
          days: 'MWF',
          startTime,
          endTime,
          room: 'TBA',
          instructors: [],
          building: null,
          dateRange: null
        })
      )
    }
  ]
});

test('courses share the lists of times', () => {
  const { courses, caches } = buildTermData([
    course('124', [[540, 590], [-1, -1]]),
    course('225', [[-2, -2], [540, 590]])
  ]);
  assert.deepEqual(caches.periods, ['0900 - 0950', 'ARRANGED', 'TBA']);
  const periods = Object.values(courses).map(([, { A: [, meetings] }]) =>
    meetings.map(([period]) => period)
  );
  assert.deepEqual(periods, [[0, 1], [2, 0]]);
});

test('the index keeps published terms, newest first', () => {
  const indexPath = path.join(folder, 'index.json');
  const fall = { term: '202608', name: 'Fall 2026' };
  const spring = { term: '202702', name: 'Spring 2027' };
  const winter = { term: '202712', name: 'Winter 2027' };
  fs.writeFileSync(
    indexPath,
    JSON.stringify({ terms: [fall, { term: '202401', name: 'No file' }] })
  );
  fs.writeFileSync(path.join(folder, '202608.json'), '{}');

  writeIndex([winter, spring], folder);
  assert.deepEqual(JSON.parse(fs.readFileSync(indexPath, 'utf-8')), {
    terms: [spring, winter, fall]
  });
});
