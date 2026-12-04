import Oscar from './Oscar';
import {
  CrawlerCourse,
  CrawlerMeeting,
  CrawlerSection,
  CrawlerTermData,
} from '../../types';

// Indices into the caches below
const NINE_AM = 0;
const TEN_AM = 1;
const ELEVEN_AM = 2;

const LECTURE = 0;
const DISCUSSION = 1;

function makeMeeting(periodIndex: number, days: string): CrawlerMeeting {
  return [periodIndex, days, 'Somewhere 101', -1, ['Doe, Jane'], 0, -1, -1];
}

function makeSection(
  crn: string,
  scheduleTypeIndex: number,
  meetings: CrawlerMeeting[]
): CrawlerSection {
  return [crn, meetings, 3, scheduleTypeIndex, 0, [], 0];
}

function makeCourse(
  title: string,
  sections: Record<string, CrawlerSection>
): CrawlerCourse {
  return [title, sections, undefined, null];
}

function makeOscar(courses: Record<string, CrawlerCourse>): Oscar {
  const data: CrawlerTermData = {
    courses,
    caches: {
      periods: ['900 - 950', '1000 - 1050', '1100 - 1150'],
      dateRanges: ['Jan 19, 2027 - May 5, 2027'],
      scheduleTypes: ['Lecture', 'Discussion/Recitation'],
      campuses: ['Urbana-Champaign'],
      attributes: [],
      gradeBases: ['Letter Graded'],
      locations: [],
      finalDates: [],
      finalTimes: [],
      fullCourseNames: {},
    },
    updatedAt: JSON.parse(JSON.stringify(new Date())) as string,
    version: 3,
  };
  return new Oscar(data, '202702');
}

// Shaped like CS 233: every lecture shares its time slot with every discussion
function makeOverlappingCourse(): CrawlerCourse {
  return makeCourse('Overlapping Lecture And Discussion', {
    AL1: makeSection('10001', LECTURE, [makeMeeting(NINE_AM, 'TR')]),
    AL2: makeSection('10002', LECTURE, [makeMeeting(NINE_AM, 'TR')]),
    BL1: makeSection('10003', DISCUSSION, [makeMeeting(NINE_AM, 'TR')]),
    BL2: makeSection('10004', DISCUSSION, [makeMeeting(NINE_AM, 'TR')]),
  });
}

function makeOtherCourse(): CrawlerCourse {
  return makeCourse('Other Course', {
    A: makeSection('20001', LECTURE, [makeMeeting(NINE_AM, 'TR')]),
    B: makeSection('20002', LECTURE, [makeMeeting(TEN_AM, 'MWF')]),
    C: makeSection('20003', LECTURE, [makeMeeting(ELEVEN_AM, 'MWF')]),
  });
}

describe('Oscar.getCombinations', () => {
  it('pairs a lecture with a discussion in the same time slot', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const combinations = oscar.getCombinations(['AAA 101'], [], [], []);
    expect(combinations.map(({ crns }) => crns)).toEqual([
      ['10001', '10003'],
      ['10001', '10004'],
      ['10002', '10003'],
      ['10002', '10004'],
    ]);
  });

  it('keeps one result after every section of a combination is pinned', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const combinations = oscar.getCombinations(
      ['AAA 101'],
      ['10001', '10003'],
      [],
      []
    );
    expect(combinations.map(({ crns }) => crns)).toEqual([[]]);
  });

  it('still offers lectures when only the overlapping discussion is pinned', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const combinations = oscar.getCombinations(['AAA 101'], ['10003'], [], []);
    expect(combinations.map(({ crns }) => crns)).toEqual([
      ['10001'],
      ['10002'],
    ]);
  });

  it('still fills in other courses around pinned overlapping sections', () => {
    const oscar = makeOscar({
      'AAA 101': makeOverlappingCourse(),
      'BBB 101': makeOtherCourse(),
    });
    const combinations = oscar.getCombinations(
      ['AAA 101', 'BBB 101'],
      ['10001', '10003'],
      [],
      []
    );
    // 20001 meets at the same time as the pinned sections, so it is left out
    expect(combinations.map(({ crns }) => crns)).toEqual([
      ['20002'],
      ['20003'],
    ]);
  });
});
