import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import * as cheerio from 'cheerio';
import { parseSubject } from '../src/scraper';
import { DataWriter } from '../src/writer';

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
        attributes: [],
        dateRange: 'Jan 19, 2027 - May 5, 2027',
        meetings: [
          {
            days: 'MW',
            startTime: 720,
            endTime: 830,
            room: 'AUD Foellinger Auditorium',
            instructors: ['Fowler, M'],
            isOnline: false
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
    meetings.map(m => [m.days, m.startTime, m.room, m.isOnline, m.instructors[0]])
  ]);
  assert.deepEqual(summary, [
    // No section number, so it goes by its CRN
    ['1', [['', -1, 'ONLINE', true, 'Unassigned Instructor']]],
    ['B', [['F', 540, 'TBA', true, 'Unassigned Instructor']]],
    ['C', [['', -2, 'TBA', true, 'Unassigned Instructor']]]
  ]);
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
  const writer = new DataWriter();
  const [, sections] = writer.convertCourse(
    parseSections(
      section('1', full) +
        section('2', half) +
        section('3', full) +
        section('4', '') +
        section('5', '<startDate>soon</startDate><endDate>05-05-27Z</endDate>')
    )
  );
  const dateRangeIndices = Object.values(sections).map(
    ([, meetings]) => meetings[0]?.[5]
  );
  assert.deepEqual(dateRangeIndices, [0, 1, 0, -1, -1]);
  assert.deepEqual(writer.generateTermData({}).caches.dateRanges, [
    'Jan 19, 2027 - May 5, 2027',
    'Mar 15, 2027 - May 5, 2027'
  ]);
});

test('a blocked page has no courses', () => {
  const $ = cheerio.load('<html><body>No Sections Available</body></html>', { xml: true });
  assert.deepEqual(parseSubject($), []);
});
