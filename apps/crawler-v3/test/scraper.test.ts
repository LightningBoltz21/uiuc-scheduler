import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import axios from 'axios';
import { discoverLatestTerms, getIntConfig } from '../src/utils';
import * as cheerio from 'cheerio';
import { parseSubject } from '../src/scraper';
import { buildTermData } from '../src/writer';

const meeting = (fields: string): string => `<meeting>${fields}</meeting>`;

const parse = (courses: string) =>
  parseSubject(
    cheerio.load(
      `<?xml version="1.0" encoding="UTF-8"?>
      <ns2:subject id="CS" xmlns:ns2="http://rest.cis.illinois.edu">
        <label>Computer Science</label>
        <cascadingCourses>${courses}</cascadingCourses>
      </ns2:subject>`,
      { xml: true }
    )
  );

const parseSections = (sections: string) => {
  const [course] = parse(
    `<cascadingCourse id="CS 101">
      <label>Intro Computing: Engrg &amp; Sci</label>
      <description>Fundamental  principles.</description>
      <creditHours>3 hours.</creditHours>
      <detailedSections>${sections}</detailedSections>
    </cascadingCourse>`
  );
  assert.ok(course);
  return course;
};

test('reads a course and a normal section', () => {
  const course = parseSections(
    `<detailedSection id="31018">
      <parents><course id="101">Not the title</course></parents>
      <sectionNumber>AL1</sectionNumber>
      <startDate>01-19-27Z</startDate>
      <endDate>05-05-27Z</endDate>
      <meetings>${meeting(
        `<start>12:00PM</start><end>01:50PM</end>
        <daysOfTheWeek>MW</daysOfTheWeek>
        <roomNumber>AUD</roomNumber>
        <buildingName>Foellinger Auditorium</buildingName>
        <type code="LEC">Lecture</type>
        <instructors><instructor>Fowler, M</instructor></instructors>`
      )}</meetings>
    </detailedSection>`
  );
  assert.deepEqual(course, {
    subject: 'CS',
    number: '101',
    title: 'Intro Computing: Engrg & Sci',
    description: 'Fundamental principles.',
    creditHours: 3,
    sections: [
      {
        crn: '31018',
        sectionId: 'AL1',
        scheduleType: 'Lecture',
        creditHours: null,
        attributes: [],
        title: null,
        dateRange: 'Jan 19, 2027 - May 5, 2027',
        meetings: [
          {
            days: 'MW',
            startTime: 720,
            endTime: 830,
            room: 'AUD Foellinger Auditorium',
            instructors: ['Fowler, M'],
            building: 'Foellinger Auditorium',
            dateRange: null
          }
        ]
      }
    ]
  });
});

test('marks arranged times, online sections and unassigned rooms', () => {
  const { sections } = parseSections(
    `<detailedSection id="1"><meetings>${meeting(
      `<start>ARRANGED</start><daysOfTheWeek>n.a.</daysOfTheWeek>
      <buildingName>n.a.</buildingName><type>Online</type><instructors/>`
    )}</meetings></detailedSection>
    <detailedSection id="2"><sectionNumber>B</sectionNumber><meetings>${meeting(
      `<start>09:00AM</start><end>09:50AM</end><daysOfTheWeek>F</daysOfTheWeek>
      <buildingName>Location Pending</buildingName><type>Lecture</type><instructors/>`
    )}</meetings></detailedSection>
    <detailedSection id="3"><sectionNumber>C</sectionNumber></detailedSection>`
  );
  const summary = sections.map(({ sectionId, meetings }) => [
    sectionId,
    meetings.map(m => [m.days, m.startTime, m.room, m.building, m.instructors[0]])
  ]);
  assert.deepEqual(summary, [
    // No section number, so it goes by its CRN
    ['1', [['', -1, 'ONLINE', null, 'Unassigned Instructor']]],
    ['B', [['F', 540, 'TBA', null, 'Unassigned Instructor']]],
    ['C', [['', -2, 'TBA', null, 'Unassigned Instructor']]]
  ]);
});

test('keeps the title of a section that has its own', () => {
  const { courses } = buildTermData([
    parseSections(
      `<detailedSection id="1">
        <sectionTitle>Applied Large Language Models</sectionTitle>
      </detailedSection>
      <detailedSection id="2"></detailedSection>`
    )
  ]);
  const titles = Object.values(courses['CS 101']![1]).map(section => section[7]);
  assert.deepEqual(titles, ['Applied Large Language Models', undefined]);
});

test('lists all of a section\'s instructors once on every meeting', () => {
  const instructors = (...names: string[]): string =>
    `<instructors>${names.map(n => `<instructor>${n}</instructor>`).join('')}</instructors>`;
  const { sections } = parseSections(
    `<detailedSection id="1"><meetings>
      ${meeting(instructors('Herbold, J', 'Lu, L'))}
      ${meeting(instructors('Lu, L'))}
    </meetings></detailedSection>`
  );
  assert.deepEqual(
    sections[0]?.meetings.map(m => m.instructors),
    [['Herbold, J', 'Lu, L'], ['Herbold, J', 'Lu, L']]
  );
});

test('saves each date range once, and -1 for sections without dates', () => {
  const section = (id: string, dates: string): string =>
    `<detailedSection id="${id}">${dates}</detailedSection>`;
  const full = '<startDate>01-19-27Z</startDate><endDate>05-05-27Z</endDate>';
  const half = '<startDate>03-15-27Z</startDate><endDate>05-05-27Z</endDate>';
  const { courses, caches } = buildTermData([
    parseSections(
      section('1', full) +
        section('2', half) +
        section('3', full) +
        section('4', '') +
        section('5', '<startDate>soon</startDate><endDate>05-05-27Z</endDate>')
    )
  ]);
  const dateRangeIndices = Object.values(courses['CS 101']![1]).map(
    ([, meetings]) => meetings[0]?.[5]
  );
  assert.deepEqual(dateRangeIndices, [0, 1, 0, -1, -1]);
  assert.deepEqual(caches.dateRanges, [
    'Jan 19, 2027 - May 5, 2027',
    'Mar 15, 2027 - May 5, 2027'
  ]);
});

test('uses the dates of a single meeting, if it has its own', () => {
  const on = (dates: string): string =>
    meeting(`<meetingDateRange>${dates}</meetingDateRange>`);
  const { courses, caches } = buildTermData([
    parseSections(
      `<detailedSection id="1">
        <startDate>01-19-27Z</startDate><endDate>05-05-27Z</endDate>
        <meetings>${meeting('')}${on('03/05/27')}${on('01/25/27-03/01/27')}</meetings>
      </detailedSection>
      <detailedSection id="2">
        <meetings>${meeting('')}${on('03/05/27')}${on('soon')}</meetings>
      </detailedSection>`
    )
  ]);
  const dates = Object.values(courses['CS 101']![1]).map(([, meetings]) =>
    meetings.map(m => caches.dateRanges[m[5]])
  );
  const oneDay = 'Mar 5, 2027 - Mar 5, 2027';
  assert.deepEqual(dates, [
    ['Jan 19, 2027 - May 5, 2027', oneDay, 'Jan 25, 2027 - Mar 1, 2027'],
    [undefined, oneDay, undefined]
  ]);
});

test('uses the credits of a section, or else the most the course can have', () => {
  const [course] = parse(
    `<cascadingCourse id="CS 411">
      <label>Database Systems</label>
      <creditHours>3 OR 4 hours.</creditHours>
      <detailedSections>
        <detailedSection id="1"><creditHours>3 hours</creditHours></detailedSection>
        <detailedSection id="2"><creditHours>4 hours</creditHours></detailedSection>
        <detailedSection id="3"></detailedSection>
      </detailedSections>
    </cascadingCourse>`
  );
  assert.ok(course);
  const { courses } = buildTermData([course]);
  const credits = Object.values(courses['CS 411']![1]).map(section => section[2]);
  assert.deepEqual(credits, [3, 4, 4]);
});

test('a blocked page has no courses', () => {
  const $ = cheerio.load('<html><body>No Sections Available</body></html>', { xml: true });
  assert.deepEqual(parseSubject($), []);
});

const termListing = (...paths: string[]): string =>
  `<table><tbody>${paths
    .map(p => `<tr><td><a href="/schedule/${p}">${p}</a></td></tr>`)
    .join('')}</tbody></table>`;

const PAGES: Record<string, string> = {
  '/schedule': termListing('2027', '2026'),
  '/schedule/2027': termListing('2027/winter', '2027/spring'),
  '/schedule/2026': termListing('2026/fall', '2026/summer', '2026/spring')
};

test('finds the newest terms', async t => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(axios, 'get', async (url: string) => ({
    data: PAGES[new URL(url).pathname]
  }));
  assert.deepEqual(await discoverLatestTerms(2), [
    { year: '2027', term: 'spring' },
    { year: '2027', term: 'winter' }
  ]);
});

test('finds no terms, instead of old ones, if a year cannot be read', async t => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const failures: Record<string, () => unknown> = {
    'a failed request': () => {
      throw new Error('403');
    },
    'a blocked page': () => ({ data: '<html><body></body></html>' })
  };
  for (const [name, fail] of Object.entries(failures)) {
    t.mock.method(axios, 'get', async (url: string) => {
      const { pathname } = new URL(url);
      return pathname === '/schedule/2027' ? fail() : { data: PAGES[pathname] };
    });
    assert.deepEqual(await discoverLatestTerms(2), [], name);
  }
});

test('ignores a setting that is not a number', t => {
  t.mock.method(console, 'error', () => {});
  process.env.TEST_SETTING = '250';
  assert.equal(getIntConfig('TEST_SETTING'), 250);
  process.env.TEST_SETTING = 'fast';
  assert.equal(getIntConfig('TEST_SETTING'), null);
  delete process.env.TEST_SETTING;
  assert.equal(getIntConfig('TEST_SETTING'), null);
});
