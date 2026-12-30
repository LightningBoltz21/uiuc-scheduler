import { exportCoursesToCalendar } from '../utils/misc';
import { makeCourse, makeSection, makeTermData } from '../utils/testOscar';
import Oscar from '../data/beans/Oscar';

type Calendar = { calendar: () => string; download: () => string };

let mockCalendar: Calendar;
jest.mock('./ics', () => {
  const { default: ics } = jest.requireActual<{ default: () => Calendar }>(
    './ics'
  );
  return {
    __esModule: true,
    default: (): Calendar => {
      mockCalendar = ics();
      mockCalendar.download = (): string => '';
      return mockCalendar;
    },
  };
});

it.each([
  // In May, Chicago is 5 hours behind UTC, and in December it's 6 hours
  ['May 5, 2027', '0900 - 0950', '2027-05-05T14:00:00Z'],
  ['May 5, 2027', '2000 - 2150', '2027-05-06T01:00:00Z'],
  ['Dec 9, 2026', '1900 - 2050', '2026-12-10T01:00:00Z'],
])('exports the class on the last day, %s at %s', (last, period, lastClass) => {
  const data = makeTermData({
    'CS 225': makeCourse('Data Structures', {
      // The last day is a Wednesday
      A: makeSection('10001', [[0, 'W', 'Somewhere 101', -1, [], 0, -1, -1]]),
    }),
  });
  data.caches.periods = [period];
  data.caches.dateRanges = [`Nov 1, 2026 - ${last}`];
  exportCoursesToCalendar(new Oscar(data, '202702'), ['10001'], [], '202702');

  // Like 20270506T045959Z
  const [, date = '', time = ''] =
    /UNTIL=(\d+)T(\d+)Z/.exec(mockCalendar.calendar()) ?? [];
  const until = Date.parse(
    `${date.replace(/(....)(..)(..)/, '$1-$2-$3')}T` +
      `${time.replace(/(..)(..)(..)/, '$1:$2:$3')}Z`
  );
  expect(until).toBeGreaterThanOrEqual(Date.parse(lastClass));
  // But not the one a week later
  const weekLater = Date.parse(lastClass) + 6 * 24 * 60 * 60 * 1000;
  expect(until).toBeLessThan(weekLater);
});
