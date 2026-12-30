// Small course data for tests

import Oscar from '../data/beans/Oscar';
import {
  CrawlerCourse,
  CrawlerMeeting,
  CrawlerSection,
  CrawlerTermData,
} from '../types';

export const PERIODS = [
  '900 - 950',
  '1000 - 1050',
  '1100 - 1150',
  'TBA',
  'ARRANGED',
];
export const [NINE_AM, TEN_AM, ELEVEN_AM, TBA, ARRANGED] = [0, 1, 2, 3, 4];
export const SCHEDULE_TYPES = [
  'Lecture',
  'Discussion/Recitation',
  'Laboratory',
  'Laboratory-Discussion',
  'Quiz',
  'Lecture-Discussion',
  'Online',
  'Online Lecture',
  'Online Discussion',
  'Independent Study',
  'Online Lecture Discussion',
];
export const [LECTURE, DISCUSSION] = [0, 1];

export function makeMeeting(periodIndex: number, days: string): CrawlerMeeting {
  return [periodIndex, days, 'Somewhere 101', -1, ['Doe, Jane'], 0, -1, -1];
}

export function makeSection(
  crn: string,
  meetings: CrawlerMeeting[],
  scheduleTypeIndex = LECTURE
): CrawlerSection {
  return [crn, meetings, 3, scheduleTypeIndex, 0, [], 0];
}

export function makeCourse(
  title: string,
  sections: Record<string, CrawlerSection>
): CrawlerCourse {
  return [title, sections, undefined, null];
}

export function makeTermData(
  courses: Record<string, CrawlerCourse>
): CrawlerTermData {
  return {
    courses,
    caches: {
      periods: PERIODS,
      dateRanges: ['Aug 17, 2026 - Dec 10, 2026'],
      scheduleTypes: SCHEDULE_TYPES,
      campuses: ['Urbana-Champaign'],
      attributes: [],
      gradeBases: ['Letter Graded'],
      locations: [],
      finalDates: [],
      finalTimes: [],
      fullCourseNames: {},
    },
    updatedAt: new Date().toISOString(),
    version: 3,
  };
}

export function makeOscar(
  courses: Record<string, CrawlerCourse>,
  term = '202608',
  isPartial = false
): Oscar {
  return new Oscar(makeTermData(courses), term, isPartial);
}
