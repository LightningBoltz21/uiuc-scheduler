import Oscar from './beans/Oscar';
import { SORTING_OPTIONS } from './bestCombinations';
import { CrawlerMeeting, Event } from '../types';
import { makeCourse, makeSection, makeTermData } from '../utils/testOscar';

// `bestCombinations.test.ts` compares two ways of searching, but both ask the
// same functions whether classes overlap. So this checks the answers.

const FIRST_HALF = 'Jan 19, 2027 - Mar 12, 2027';
const SECOND_HALF = 'Mar 15, 2027 - May 5, 2027';

/** When a class meets, like "MWF 1000 - 1050" */
type Times = string[];

/** Each course has one class for each of its lists of times */
function makeOscar(
  courses: Record<string, Times[]>,
  dates: string[] = []
): Oscar {
  const data = makeTermData({});
  const periods: string[] = [];
  data.caches.periods = periods;
  data.caches.dateRanges = [FIRST_HALF, SECOND_HALF];
  Object.entries(courses).forEach(([id, classes], courseIndex) => {
    const dateIndex = data.caches.dateRanges.indexOf(dates[courseIndex] ?? '');
    const sections = classes.map((times, i) => {
      const meetings = times.map<CrawlerMeeting>((time) => {
        const [days = '', ...period] = time.split(' ');
        const periodIndex = periods.push(period.join(' ')) - 1;
        return [periodIndex, days, 'Room', -1, [], dateIndex, -1, -1];
      });
      const name = String.fromCharCode(65 + i);
      return [name, makeSection(`${id} ${name}`, meetings)] as const;
    });
    data.courses[id] = makeCourse(id, Object.fromEntries(sections));
  });
  return new Oscar(data, '202702');
}

function getSuggestions(
  oscar: Oscar,
  events: Event[] = [],
  sort = 0
): string[] {
  const courseIds = oscar.courses.map(({ id }) => id);
  return oscar
    .getBestCombinations(courseIds, [], [], events, sort, 100)
    .crnsList.map((crns) => crns.join(', '));
}

/** Makes an event out of times like "MWF 1000 - 1050" */
function makeEvent(time: string): Event {
  const event = makeOscar({ 'EVENT 1': [[time]] }).courses[0]?.sections[0]
    ?.meetings[0];
  if (!event?.period) throw new Error(`Not a time: ${time}`);
  return { id: '1', name: 'Work', period: event.period, days: event.days };
}

const FIT = 'fit';
const CLASH = 'clash';

describe.each([
  ['at the same time', 'MWF 1000 - 1050', ['MWF 1000 - 1050'], CLASH],
  ['right after each other', 'TR 1050 - 1200', ['TR 0930 - 1050'], FIT],
  ['that start during the other', 'TR 1000 - 1130', ['TR 0930 - 1050'], CLASH],
  ['during a longer one', 'TR 1000 - 1050', ['TR 0900 - 1150'], CLASH],
  [
    'at the same time on other days',
    'MWF 1000 - 1050',
    ['TR 1000 - 1050'],
    FIT,
  ],
  ['that share one of their days', 'W 1000 - 1050', ['MWF 1000 - 1050'], CLASH],
  [
    'where only one of the meetings overlaps',
    'R 1500 - 1550',
    ['MW 0900 - 0950', 'R 1400 - 1650'],
    CLASH,
  ],
  // Like EPOL 536 and 542, although the calendar doesn't show weekends
  ['on a Saturday', 'S 0900 - 1200', ['T 1730 - 2130', 'S 0900 - 1200'], CLASH],
  ['on a Sunday', 'U 0900 - 1040', ['FSU 0900 - 1159'], CLASH],
  ['on both days of a weekend', 'S 0900 - 1040', ['U 0900 - 1040'], FIT],
  ['with an unknown time', 'MWF 1000 - 1050', ['MWF TBA'], FIT],
])('classes %s', (_, time, otherTimes, expected) => {
  const isFit = (suggestions: string[]): string =>
    suggestions.length > 0 ? FIT : CLASH;

  it(expected, () => {
    const oscar = makeOscar({ 'CS 1': [[time]], 'CS 2': [otherTimes] });
    expect(isFit(getSuggestions(oscar))).toBe(expected);
    const reversed = makeOscar({ 'CS 1': [otherTimes], 'CS 2': [[time]] });
    expect(isFit(getSuggestions(reversed))).toBe(expected);
  });

  it(`${expected} with your own events too`, () => {
    const oscar = makeOscar({ 'CS 1': [otherTimes] });
    expect(isFit(getSuggestions(oscar, [makeEvent(time)]))).toBe(expected);
  });
});

it('assumes that a class without dates meets the whole term', () => {
  const courses = { 'CS 1': [['M 1000 - 1050']], 'CS 2': [['M 1000 - 1050']] };
  const getCount = (...dates: string[]): number =>
    getSuggestions(makeOscar(courses, dates)).length;
  expect(getCount(FIRST_HALF, SECOND_HALF)).toBe(1);
  expect(getCount(FIRST_HALF, FIRST_HALF)).toBe(0);
  expect(getCount(FIRST_HALF, 'unknown')).toBe(0);
  expect(getCount('unknown', SECOND_HALF)).toBe(0);
});

it('sorts the suggestions like the menu says', () => {
  const oscar = makeOscar({
    'CS 1': [['M 0800 - 1100'], ['M 1200 - 1250'], ['M 1700 - 1950']],
  });
  const firstBy = SORTING_OPTIONS.map(({ label }, sort) => [
    label,
    getSuggestions(oscar, [], sort)[0],
  ]);
  expect(firstBy).toEqual([
    ['Most Compact', 'CS 1 B'],
    ['Earliest Ending', 'CS 1 A'],
    ['Latest Beginning', 'CS 1 C'],
  ]);
});
