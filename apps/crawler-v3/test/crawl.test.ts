// Runs the whole crawler against a pretend Course Explorer, and checks what it
// leaves in the data folder, which is what goes on the live site

import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, beforeEach, test, TestContext } from 'node:test';
import axios from 'axios';

// The crawler saves its data next to its source, so this runs a copy of it
const APP = path.join(__dirname, '..');
const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crawl-')));
const DATA = path.join(folder, 'data');
fs.cpSync(path.join(APP, 'src'), path.join(folder, 'src'), { recursive: true });
fs.symlinkSync(path.join(APP, 'node_modules'), path.join(folder, 'node_modules'));
process.chdir(folder);
after(() => {
  process.chdir(APP);
  fs.rmSync(folder, { recursive: true, force: true });
});

/** Each course is a list of times, one for each of its sections */
type Subject = Record<string, string[]>;
const CS: Subject = { 124: ['09:00AM', '10:00AM'], 225: ['11:00AM'] };
const MATH: Subject = { 221: ['01:00PM'], 231: ['02:00PM', '03:00PM'] };

const makeSubject = (subject: string, courses: Subject): string =>
  `<subject>${Object.entries(courses)
    .map(
      ([number, times]) => `<cascadingCourse id="${subject} ${number}">
        <label>Course ${number}</label>
        ${times
          .map(
            (start, i) => `<detailedSection id="${number}${i}">
              <sectionNumber>A${i}</sectionNumber>
              <meetings><meeting>
                <start>${start}</start><end>${start.replace(':00', ':50')}</end>
                <daysOfTheWeek>MWF</daysOfTheWeek>
              </meeting></meetings>
            </detailedSection>`
          )
          .join('')}
      </cascadingCourse>`
    )
    .join('')}</subject>`;
const makeTerm = (...subjects: string[]): string =>
  `<term><subjects>${subjects
    .map(subject => `<subject id="${subject}">${subject}</subject>`)
    .join('')}</subjects></term>`;
const EMPTY_PAGE = '<html><body>No Sections Available</body></html>';
const BLOCKED = Object.assign(new Error('403'), { response: { status: 403 } });

type Pages = Record<string, string | Error>;
const PAGES: Pages = {
  '2027/spring.xml': makeTerm('CS', 'MATH'),
  '2027/spring/CS.xml?mode=cascade': makeSubject('CS', CS),
  '2027/spring/MATH.xml?mode=cascade': makeSubject('MATH', MATH),
  '2026/fall.xml': makeTerm('CS'),
  '2026/fall/CS.xml?mode=cascade': makeSubject('CS', CS)
};
const SPRING = [
  '2027/spring.xml',
  '2027/spring/CS.xml?mode=cascade',
  '2027/spring/MATH.xml?mode=cascade'
];
const FALL = ['2026/fall.xml', '2026/fall/CS.xml?mode=cascade'];

let now = Date.now();

/**
 * Runs the crawler once, and returns its exit code, what it asked for, and how
 * long it waited before each of those requests
 */
async function crawl(
  t: TestContext,
  pages: Pages,
  env: Record<string, string> = { SPECIFIED_TERMS: '2027/spring,2026/fall' }
): Promise<{ exitCode: unknown; requests: string[]; waits: number[] }> {
  const requests: string[] = [];
  const waits: number[] = [];
  t.mock.method(axios, 'get', async (url: string) => {
    const page = url.replace(/^.*\/schedule\/?/, '');
    requests.push(page);
    waits[requests.length - 1] ??= 0;
    const answer = pages[page] ?? new Error(`No page for ${page}`);
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
  // Don't wait between requests, but don't do everything in the same moment
  t.mock.method(globalThis, 'setTimeout', (run: () => void, wait: number) => {
    waits[requests.length] = (waits[requests.length] ?? 0) + wait;
    return setImmediate(run);
  });
  t.mock.method(Date, 'now', () => (now += 1));
  const finished = new Promise(resolve => {
    // It never waits for anything after one of these messages
    const handleMessage = (message = ''): void => {
      if (/terms completed|No terms to scrape/.test(message)) setImmediate(resolve);
    };
    t.mock.method(console, 'log', handleMessage);
    t.mock.method(console, 'error', handleMessage);
  });

  Object.assign(process.env, env);
  for (const file of Object.keys(require.cache)) {
    if (file.startsWith(folder)) delete require.cache[file];
  }
  require(path.join(folder, 'src', 'index.ts'));
  await finished;

  Object.keys(env).forEach(key => delete process.env[key]);
  const { exitCode } = process;
  process.exitCode = undefined;
  t.mock.restoreAll();
  return { exitCode: exitCode ?? 0, requests, waits };
}

const readJson = (file: string): any =>
  JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf-8'));
/** How many sections each published term has, in the order of the index */
const getPublished = (): [string, number][] =>
  readJson('index.json').terms.map(({ term }: { term: string }) => [
    term,
    countSections(term)
  ]);
const countSections = (term: string): number =>
  Object.values<any>(readJson(`${term}.json`).courses).reduce(
    (total, course) => total + Object.keys(course[1]).length,
    0
  );
const publish = (term: string, name: string, sectionCount: number): void => {
  const sections = Array.from({ length: sectionCount }, (_, i) => [`A${i}`, []]);
  const courses = { 'CS 100': ['Old', Object.fromEntries(sections)] };
  fs.writeFileSync(path.join(DATA, `${term}.json`), JSON.stringify({ courses }));
  const index = path.join(DATA, 'index.json');
  const terms = fs.existsSync(index) ? readJson('index.json').terms : [];
  fs.writeFileSync(index, JSON.stringify({ terms: [...terms, { term, name }] }));
};

// The last crawl had one section more in the spring, and an older term
beforeEach(() => {
  fs.rmSync(DATA, { recursive: true, force: true });
  fs.mkdirSync(DATA);
  fs.copyFileSync(path.join(APP, 'coordinates.csv'), path.join(DATA, 'coordinates.csv'));
  publish('202702', 'Spring 2027', 7);
  publish('202605', 'Summer 2026', 1);
});
const BEFORE = [
  ['202702', 7],
  ['202605', 1]
];

test('publishes the finished terms next to the older ones', async t => {
  const { exitCode, requests } = await crawl(t, PAGES);
  assert.equal(exitCode, 0);
  assert.deepEqual(requests, [...SPRING, ...FALL]);
  assert.deepEqual(getPublished(), [
    ['202702', 6],
    ['202608', 3],
    ['202605', 1]
  ]);
  // The progress isn't part of the site
  assert.deepEqual(fs.readdirSync(DATA).sort(), [
    '202605.json',
    '202608.json',
    '202702.json',
    'coordinates.csv',
    'index.json'
  ]);
});

test('waits before it asks for a subject, so that it is not blocked', async t => {
  const env = { SPECIFIED_TERMS: '2027/spring' };
  // The waits are up to 30% shorter or longer, at random
  const { waits } = await crawl(t, PAGES, env);
  assert.equal(waits.length, SPRING.length);
  waits.slice(1).forEach(wait => assert.ok(wait >= 350 && wait <= 650, `${wait} ms`));

  const slower = await crawl(t, PAGES, { ...env, REQUEST_DELAY_MS: '3000' });
  slower.waits.slice(1).forEach(wait => assert.ok(wait >= 2100, `${wait} ms`));
});

test('saves each class the way that the website reads it', async t => {
  const section = `<detailedSection id="31224">
      <sectionNumber>AB1</sectionNumber>
      <startDate>01-19-27Z</startDate><endDate>05-05-27Z</endDate>
      <meetings>
        <meeting>
          <type code="LAB">Laboratory</type>
          <start>12:30PM</start><end>01:50PM</end>
          <daysOfTheWeek>TR</daysOfTheWeek>
          <roomNumber>1404</roomNumber>
          <buildingName>Siebel Center for Comp Sci</buildingName>
          <instructors><instructor>Doe, J</instructor><instructor>Roe, K</instructor></instructors>
        </meeting>
        <meeting>
          <type code="LAB">Laboratory</type>
          <start>09:00AM</start><end>09:50AM</end>
          <daysOfTheWeek>F</daysOfTheWeek>
          <roomNumber>1</roomNumber>
          <buildingName>Altgeld Hall</buildingName>
        </meeting>
      </meetings>
    </detailedSection>`;
  const subject = makeSubject('CS', { 225: ['11:00AM'] }).replace(
    '</cascadingCourse>',
    `${section}</cascadingCourse>`
  );
  const pages = {
    '2027/winter.xml': makeTerm('CS'),
    '2027/winter/CS.xml?mode=cascade': subject
  };
  await crawl(t, pages, { SPECIFIED_TERMS: '2027/winter' });

  // The class only has positions in these lists
  const { courses, caches } = readJson('202712.json');
  const [crn, meetings, , type] = courses['CS 225'][1].AB1;
  assert.equal(crn, '31224');
  assert.equal(caches.scheduleTypes[type], 'Laboratory');
  assert.deepEqual(
    meetings.map(([period, days, room, location, instructors, dates]: any[]) => ({
      period: caches.periods[period],
      days,
      room,
      location: caches.locations[location],
      instructors,
      dates: caches.dateRanges[dates]
    })),
    [
      {
        period: '1230 - 1350',
        days: 'TR',
        room: '1404 Siebel Center for Comp Sci',
        location: { lat: 40.11380515934119, long: -88.22490788390387 },
        instructors: ['Doe, J', 'Roe, K'],
        dates: 'Jan 19, 2027 - May 5, 2027'
      },
      {
        period: '0900 - 0950',
        days: 'F',
        room: '1 Altgeld Hall',
        location: { lat: 40.1093345, long: -88.2283953 },
        instructors: ['Doe, J', 'Roe, K'],
        dates: 'Jan 19, 2027 - May 5, 2027'
      }
    ]
  );
  // Winter 2027 starts in December 2026
  const [, winter] = readJson('index.json').terms;
  assert.deepEqual(winter, { term: '202712', name: 'Winter 2026-2027' });
});

test('stops when it is blocked, and goes on from there the next time', async t => {
  const blocked = await crawl(t, { ...PAGES, [SPRING[2]!]: BLOCKED });
  // The workflow only tries again soon after an exit code of 1
  assert.equal(blocked.exitCode, 1);
  assert.deepEqual(blocked.requests, SPRING);
  assert.deepEqual(getPublished(), BEFORE);

  const resumed = await crawl(t, PAGES);
  assert.equal(resumed.exitCode, 0);
  assert.deepEqual(resumed.requests, [SPRING[2], ...FALL]);
  assert.deepEqual(getPublished(), [
    ['202702', 6],
    ['202608', 3],
    ['202605', 1]
  ]);
});

test('goes on with the next term after a failed request', async t => {
  const pages = { ...PAGES, [SPRING[1]!]: new Error('socket hang up') };
  const failed = await crawl(t, pages);
  assert.equal(failed.exitCode, 1);
  assert.deepEqual(failed.requests, [...SPRING.slice(0, 2), ...FALL]);
  // The next run comes soon, and then publishes both
  assert.deepEqual(getPublished(), BEFORE);
  await crawl(t, PAGES);
  assert.equal(countSections('202702'), 6);
});

for (const [name, pages] of Object.entries<Pages>({
  'a list without subjects': { [SPRING[0]!]: EMPTY_PAGE },
  'a subject without courses': { [SPRING[2]!]: EMPTY_PAGE },
  'courses without a title': {
    [SPRING[2]!]: makeSubject('MATH', MATH).replace(/<label>.*?<\/label>/g, '')
  }
})) {
  test(`takes ${name} as being blocked`, async t => {
    const { exitCode, requests } = await crawl(t, { ...PAGES, ...pages });
    assert.equal(exitCode, 1);
    // It would be blocked for the next term too
    assert.deepEqual(
      requests.filter(page => FALL.includes(page)),
      []
    );
    assert.deepEqual(getPublished(), BEFORE);
  });
}

test('tries again later if there are no terms', async t => {
  const { exitCode } = await crawl(t, { '': EMPTY_PAGE }, {});
  assert.equal(exitCode, 1);
  assert.deepEqual(getPublished(), BEFORE);
});

for (const [name, courses] of Object.entries<Subject>({
  // Course Explorer did this for most of Spring 2027
  'most courses have no sections': {
    1: ['09:00AM', '10:00AM', '11:00AM', '01:00PM', '02:00PM'],
    2: [],
    3: []
  },
  'less than half of the sections are left': { 124: ['09:00AM', '10:00AM', '11:00AM'] }
})) {
  test(`keeps the published term if ${name}`, async t => {
    const pages = {
      ...PAGES,
      [SPRING[0]!]: makeTerm('CS'),
      [SPRING[1]!]: makeSubject('CS', courses)
    };
    const { exitCode } = await crawl(t, pages);
    // Trying again soon wouldn't help, and the fall is fine
    assert.equal(exitCode, 2);
    assert.deepEqual(getPublished(), [
      ['202702', 7],
      ['202608', 3],
      ['202605', 1]
    ]);

    // The next crawl doesn't start from the same bad data
    const { requests } = await crawl(t, PAGES);
    assert.deepEqual(requests, [...SPRING, ...FALL]);
    assert.equal(countSections('202702'), 6);
  });
}

test('publishes a big drop when told to', async t => {
  const pages = {
    ...PAGES,
    [SPRING[0]!]: makeTerm('CS'),
    [SPRING[1]!]: makeSubject('CS', { 124: ['09:00AM'] })
  };
  const { exitCode } = await crawl(t, pages, {
    SPECIFIED_TERMS: '2027/spring',
    ALLOW_SECTION_DROP: '1'
  });
  assert.equal(exitCode, 0);
  assert.equal(countSections('202702'), 1);
});
