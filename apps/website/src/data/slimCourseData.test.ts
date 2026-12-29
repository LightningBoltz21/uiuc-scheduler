import { CrawlerTermData } from '../types';
import Oscar from './beans/Oscar';
// The script runs in plain Node during the deploy, so it isn't TypeScript
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import * as script from '../../scripts/slimCourseData';

const { slimTermData, sampleTermData } = script as Record<
  'slimTermData' | 'sampleTermData',
  (data: CrawlerTermData) => CrawlerTermData
>;

const termData: CrawlerTermData = {
  courses: {
    'CS 225': [
      'Data Structures &amp; Algorithms',
      {
        AL1: [
          '1',
          [[0, 'MWF', 'Hall 1', 0, ['Doe, J'], -1, -1, -1]],
          4,
          0,
          0,
          [],
          -1,
        ],
        AYA: [
          '2',
          [[1, 'T', 'Hall 2', 1, ['Roe, K'], -1, -1, -1]],
          4,
          1,
          0,
          [],
          -1,
        ],
      },
      [],
      'A long description that the website never shows.',
    ],
    'CS 591': ['Seminar', {}, [], null],
  },
  caches: {
    periods: ['1100 - 1150', '0900 - 1050'],
    dateRanges: [],
    scheduleTypes: ['Lecture', 'Laboratory'],
    campuses: [],
    attributes: [],
    gradeBases: [],
    locations: [
      { lat: 40.1, long: -88.2 },
      { lat: 40.2, long: -88.3 },
    ],
    finalDates: [],
    finalTimes: [],
    fullCourseNames: {},
  },
  updatedAt: '2026-12-28T05:48:35.810Z',
  version: 3,
};

// `dateRange` falls back to the current time, so pin it
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2027-01-01T12:00:00Z'));
});
afterEach(() => {
  jest.useRealTimers();
});

describe('slimTermData', () => {
  it('drops descriptions and keeps everything else', () => {
    const slimmed = slimTermData(termData);
    expect(JSON.stringify(slimmed)).not.toContain('long description');
    expect(slimmed.courses['CS 225']).toEqual(
      termData.courses['CS 225']?.slice(0, 3)
    );
    expect({ ...slimmed, courses: null }).toEqual({
      ...termData,
      courses: null,
    });
  });

  it('gives the website the same courses as the full data', () => {
    const full = new Oscar(termData, '202702');
    const slimmed = new Oscar(slimTermData(termData), '202702');
    expect(slimmed.courses).toEqual(full.courses);
    expect(slimmed.crnMap).toEqual(full.crnMap);
    expect(slimmed.courseMap['CS 225']?.sections).toHaveLength(2);
  });
});

describe('sampleTermData', () => {
  it('keeps only the sample courses', () => {
    const sample = sampleTermData(termData);
    expect(sample).toEqual({
      ...termData,
      courses: { 'CS 225': termData.courses['CS 225'] },
    });
  });
});
