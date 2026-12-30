import buildSampleSchedule from './sampleCourses';
import sampleCourseIds from './sampleCourseIds.json';
import {
  DISCUSSION,
  LECTURE,
  makeCourse,
  makeSection,
  makeTermData,
} from '../utils/testOscar';
import { CrawlerCourse, CrawlerSection } from '../types';
import Oscar from './beans/Oscar';

const PERIODS = ['0800 - 0850', '1000 - 1050', '1100 - 1150', '1200 - 1250'];
const [EIGHT, TEN, ELEVEN, NOON] = [0, 1, 2, 3] as const;
const [FIRST = '', SECOND = ''] = sampleCourseIds;

/** Like CS 124, with a class for each time. The IDs are also the CRNs. */
const makeSections = (
  type: number,
  times: Record<string, number>
): Record<string, CrawlerSection> =>
  Object.fromEntries(
    Object.entries(times).map(([id, time]) => [
      id,
      makeSection(id, [[time, 'M', '1 Hall', -1, [], 0, -1, -1]], type),
    ])
  );

/** The sample schedule for two courses with lectures and discussions */
function getSample(
  first: [lectures: Record<string, number>, labs: Record<string, number>],
  second: [lectures: Record<string, number>, labs: Record<string, number>]
): string[] | undefined {
  const makeLabCourse = ([lectures, labs]: typeof first): CrawlerCourse =>
    makeCourse('Test', {
      ...makeSections(LECTURE, lectures),
      ...makeSections(DISCUSSION, labs),
    });
  const data = makeTermData({
    [FIRST]: makeLabCourse(first),
    [SECOND]: makeLabCourse(second),
  });
  data.caches.periods = PERIODS;
  return buildSampleSchedule(new Oscar(data, '202702'))?.crns;
}

describe('the sample schedule', () => {
  it('has a discussion that fits for every lecture', () => {
    expect(
      getSample(
        [{ AL1: TEN }, { ADA: TEN, ADB: ELEVEN }],
        [
          { BL1: TEN, CL1: NOON },
          { BDA: ELEVEN, CDA: ELEVEN, CDB: EIGHT },
        ]
      )
    ).toEqual(['AL1', 'ADB', 'CL1', 'CDB']);
  });

  it('avoids classes before 9 am if it can', () => {
    expect(
      getSample(
        [
          { AL1: EIGHT, BL1: TEN },
          { ADA: NOON, BDA: ELEVEN },
        ],
        [{ CL1: NOON }, { CDA: EIGHT }]
      )
    ).toEqual(['BL1', 'BDA', 'CL1', 'CDA']);
  });

  it('leaves out a lecture without a discussion that fits', () => {
    expect(
      getSample([{ AL1: TEN }, { ADA: ELEVEN }], [{ BL1: NOON }, { BDA: TEN }])
    ).toBeUndefined();
  });
});
