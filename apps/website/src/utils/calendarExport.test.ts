import Oscar from '../data/beans/Oscar';
import { CrawlerMeeting, Event } from '../types';
import { exportCoursesToCalendar } from './misc';

type Rule = { freq: string; until: string; byday: string[] };
type Exported = { subject: string; begin: Date; end: Date; rule: Rule };

const mockExported: Exported[] = [];
jest.mock('../vendor/ics', () => ({
  __esModule: true,
  default: (): unknown => ({
    addEvent: (
      subject: string,
      _description: string,
      _location: string,
      begin: Date,
      end: Date,
      rule: Rule
    ): void => {
      mockExported.push({ subject, begin, end, rule });
    },
    download: (): void => undefined,
  }),
}));

const NO_DATES = -1;
const FIRST_HALF = 0;

function exportMeeting(
  meeting: { period?: number; days: string; dates?: number },
  term = '202702',
  events: Event[] = []
): Exported[] {
  const { period = 0, days, dates = NO_DATES } = meeting;
  const crawled: CrawlerMeeting = [period, days, 'Room', -1, [], dates, -1, -1];
  const oscar = new Oscar(
    {
      courses: {
        'CS 225': [
          'Data Structures',
          { A: ['10001', [crawled], 4, 0, 0, [], 0] },
          undefined,
          null,
        ],
      },
      caches: {
        periods: ['1000 - 1050', 'ARRANGED'],
        dateRanges: ['Jan 19, 2027 - Mar 12, 2027'],
        scheduleTypes: ['Lecture'],
        campuses: [],
        attributes: [],
        gradeBases: [],
        locations: [],
        finalDates: [],
        finalTimes: [],
        fullCourseNames: {},
      },
      updatedAt: '2027-01-01T00:00:00.000Z',
      version: 3,
    },
    term
  );
  mockExported.length = 0;
  exportCoursesToCalendar(oscar, ['10001'], events, term);
  return [...mockExported];
}

const day = (date: Date | undefined): string => date?.toDateString() ?? '';

/** The day in Chicago, wherever this test runs */
const lastDay = (exported: Exported | undefined): string =>
  new Date(exported?.rule.until ?? '').toLocaleDateString('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'full',
  });

describe('exportCoursesToCalendar', () => {
  it('starts and ends a class with the term when its dates are unknown', () => {
    const [exported] = exportMeeting({ days: 'MWF' });
    expect(day(exported?.begin)).toBe('Wed Jan 06 2027');
    expect(exported?.begin.getHours()).toBe(10);
    expect(exported?.end.getMinutes()).toBe(50);
    expect(lastDay(exported)).toBe('Monday, May 10, 2027');
    expect(exported?.rule.byday).toEqual(['MO', 'WE', 'FR']);
  });

  it('uses the dates of the class when they are known', () => {
    const [exported] = exportMeeting({ days: 'TR', dates: FIRST_HALF });
    expect(day(exported?.begin)).toBe('Tue Jan 19 2027');
    expect(lastDay(exported)).toBe('Friday, March 12, 2027');
  });

  it('keeps winter classes in the winter', () => {
    const [exported] = exportMeeting({ days: 'M' }, '202712');
    expect(day(exported?.begin)).toBe('Mon Dec 21 2026');
    expect(lastDay(exported)).toBe('Wednesday, January 20, 2027');
  });

  it('exports classes that only meet on a weekend', () => {
    const [exported] = exportMeeting({ days: 'S' });
    expect(day(exported?.begin)).toBe('Sat Jan 09 2027');
    expect(exported?.rule.byday).toEqual(['SA']);
  });

  it('leaves out classes without a time', () => {
    expect(exportMeeting({ days: 'MWF', period: 1 })).toEqual([]);
  });

  it("exports the user's own events", () => {
    const event = {
      id: '1',
      name: 'Work',
      days: ['F'],
      period: { start: 540, end: 600 },
    };
    const [, exported] = exportMeeting({ days: 'M' }, '202702', [event]);
    expect(exported?.subject).toBe('Work');
    expect(day(exported?.begin)).toBe('Fri Jan 08 2027');
    expect(lastDay(exported)).toBe('Monday, May 10, 2027');
  });
});
