import { EMPTY_OSCAR } from './beans/Oscar';
import buildSampleSchedule from './sampleCourses';
import {
  ARRANGED,
  ELEVEN_AM,
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TBA,
  TEN_AM,
} from '../utils/testOscar';

describe('buildSampleSchedule', () => {
  it('seeds nothing for a term with no courses', () => {
    expect(buildSampleSchedule(EMPTY_OSCAR)).toBeNull();
  });

  it('seeds nothing when only one course can be drawn', () => {
    const oscar = makeOscar({
      'AAA 101': makeCourse('Only Course', {
        A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
      }),
      // Neither of these can be shown on the calendar
      'BBB 102': makeCourse('Time TBA', {
        A: makeSection('10002', [makeMeeting(TBA, 'MWF')]),
      }),
      'CCC 103': makeCourse('Arranged', {
        A: makeSection('10003', [makeMeeting(ARRANGED, '&nbsp;')]),
      }),
    });
    expect(buildSampleSchedule(oscar)).toBeNull();
  });

  it('seeds courses that are not in the preference list', () => {
    const oscar = makeOscar({
      'AAA 101': makeCourse('First', {
        A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
        B: makeSection('10002', [makeMeeting(TEN_AM, 'MWF')]),
      }),
      'BBB 102': makeCourse('Second', {
        A: makeSection('10003', [makeMeeting(ELEVEN_AM, 'TR')]),
      }),
    });

    const sampleSchedule = buildSampleSchedule(oscar);
    expect(sampleSchedule).not.toBeNull();
    expect(sampleSchedule?.courseIds).toEqual(['AAA 101', 'BBB 102']);
    // Pinning a full combination is what makes the calendar non-empty,
    // and collapses the combination list down to that one schedule
    expect(sampleSchedule?.crns).toHaveLength(2);
    expect(
      oscar.getBestCombinations(
        sampleSchedule?.courseIds ?? [],
        sampleSchedule?.crns ?? [],
        [],
        [],
        0,
        10
      ).crnsList
    ).toHaveLength(1);
  });

  it('never pins conflicting sections', () => {
    const oscar = makeOscar({
      'AAA 101': makeCourse('First', {
        A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
      }),
      // Only overlapping options; this course has to be skipped
      'BBB 102': makeCourse('Second', {
        A: makeSection('10002', [makeMeeting(NINE_AM, 'MW')]),
      }),
      'CCC 103': makeCourse('Third', {
        A: makeSection('10003', [makeMeeting(TEN_AM, 'MWF')]),
      }),
    });

    expect(buildSampleSchedule(oscar)?.courseIds).toEqual([
      'AAA 101',
      'CCC 103',
    ]);
  });

  describe('with only part of the term', () => {
    const COURSES = {
      'CS 124': makeCourse('A', {
        A: makeSection('1', [makeMeeting(NINE_AM, 'MW')]),
      }),
      'RHET 105': makeCourse('B', {
        A: makeSection('2', [makeMeeting(NINE_AM, 'TR')]),
      }),
      'PSYC 100': makeCourse('C', {
        A: makeSection('3', [makeMeeting(TEN_AM, 'MW')]),
      }),
      'CHEM 102': makeCourse('D', {
        A: makeSection('4', [makeMeeting(TEN_AM, 'TR')]),
      }),
    };
    const OTHER = {
      'AAA 101': makeCourse('Other', {
        A: makeSection('5', [makeMeeting(ELEVEN_AM, 'MWF')]),
      }),
    };

    it('gives the same result as the whole term', () => {
      const whole = makeOscar({ ...OTHER, ...COURSES });
      const part = makeOscar(COURSES, '202608', true);
      expect(buildSampleSchedule(part)?.courseIds).toHaveLength(4);
      expect(buildSampleSchedule(part)).toEqual(buildSampleSchedule(whole));
    });

    it('gives no result if it would need the other courses', () => {
      const { 'CS 124': unused, ...three } = COURSES;
      expect(unused).toBeDefined();
      expect(buildSampleSchedule(makeOscar(three, '202608', true))).toBeNull();
      const whole = makeOscar({ ...OTHER, ...three });
      expect(buildSampleSchedule(whole)?.courseIds).toContain('AAA 101');
    });
  });

  it('is deterministic', () => {
    const oscar = makeOscar({
      'AAA 101': makeCourse('First', {
        A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
        B: makeSection('10002', [makeMeeting(TEN_AM, 'MWF')]),
      }),
      'BBB 102': makeCourse('Second', {
        A: makeSection('10003', [makeMeeting(ELEVEN_AM, 'TR')]),
      }),
    });

    expect(buildSampleSchedule(oscar)).toEqual(buildSampleSchedule(oscar));
  });
});
