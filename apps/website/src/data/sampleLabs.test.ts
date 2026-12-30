import { CrawlerCourse, CrawlerSection } from '../types';
import {
  DISCUSSION,
  LECTURE,
  makeCourse,
  makeSection,
  makeTermData,
} from '../utils/testOscar';
import Oscar from './beans/Oscar';
import buildSampleSchedule, { SampleSchedule } from './sampleCourses';
import sampleCourseIds from './sampleCourseIds.json';

const PERIODS = [8, 10, 11, 12, 14, 16].map((hour) => `${hour}00 - ${hour}50`);

const makeClass = (
  crn: string,
  hour: number,
  type = LECTURE,
  days = 'M'
): CrawlerSection => {
  const period = PERIODS.indexOf(`${hour}00 - ${hour}50`);
  return makeSection(crn, [[period, days, '1 Hall', -1, [], 0, -1, -1]], type);
};
/** Like CS 124, with the hour of each class. The IDs are also the CRNs. */
const makeLabCourse = (
  lectures: Record<string, number>,
  discussions: Record<string, number>
): CrawlerCourse => {
  const sections = [
    ...Object.entries(lectures).map(
      ([id, hour]) => [id, makeClass(id, hour)] as const
    ),
    ...Object.entries(discussions).map(
      ([id, hour]) => [id, makeClass(id, hour, DISCUSSION)] as const
    ),
  ];
  return makeCourse('Test', Object.fromEntries(sections));
};

function getSample(...courses: CrawlerCourse[]): SampleSchedule | null {
  const data = makeTermData(
    Object.fromEntries(
      courses.map((course, i) => [sampleCourseIds[i] ?? '', course])
    )
  );
  data.caches.periods = PERIODS;
  return buildSampleSchedule(new Oscar(data, '202702'));
}

describe('the sample schedule', () => {
  it('has a discussion for every lecture, and they all fit', () => {
    const sample = getSample(
      makeLabCourse({ AL1: 10 }, { ADA: 10, ADB: 11 }),
      // The first one is at the same time as the other lecture
      makeLabCourse({ BL1: 10, CL1: 12 }, { BDA: 14, CDA: 11, CDB: 16 })
    );
    expect(sample?.crns).toEqual(['AL1', 'ADB', 'CL1', 'CDB']);
  });

  it('has no classes before 9 am if there are others', () => {
    const sample = getSample(
      makeLabCourse({ AL1: 8, BL1: 14 }, { ADA: 11, BDA: 11 }),
      makeLabCourse({ CL1: 10 }, { CDA: 12 })
    );
    expect(sample?.crns).toEqual(['BL1', 'BDA', 'CL1', 'CDA']);
  });

  it('leaves out a lecture without a discussion that fits', () => {
    const sample = getSample(
      makeLabCourse({ AL1: 10 }, { ADA: 11 }),
      makeLabCourse({ BL1: 12 }, { BDA: 10 }),
      makeLabCourse({ CL1: 14 }, { CDA: 16 })
    );
    expect(sample?.crns).toEqual(['AL1', 'ADA', 'CL1', 'CDA']);
  });

  it('has no courses with millions of combinations', () => {
    // 150 sections each, all at different times
    const days = Array.from({ length: 25 }, (_, i) =>
      Array.from('MTWRF')
        .filter((__, day) => Math.floor((i + 1) / 2 ** day) % 2 === 1)
        .join('')
    );
    const makeBigCourse = (_: unknown, i: number): CrawlerCourse => {
      const sections = days.flatMap((day) =>
        [8, 10, 11, 12, 14, 16].map((hour) => {
          const crn = `${i}-${day}-${hour}`;
          return [crn, makeClass(crn, hour, LECTURE, day)] as const;
        })
      );
      const course = makeCourse('Big', Object.fromEntries(sections));
      return course;
    };
    const sample = getSample(...Array.from({ length: 4 }, makeBigCourse));
    // Four of them would have 500 million
    expect(sample?.courseIds).toHaveLength(2);
  });
});
