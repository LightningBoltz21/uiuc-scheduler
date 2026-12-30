import { Immutable } from 'immer';

import { Course, Section } from '.';
import { stringToTime } from '../../utils/misc';
import {
  Period,
  DateRange,
  Location,
  CrawlerTermData,
  Event,
} from '../../types';
import { ErrorWithFields, softError } from '../../log';
import findBestCombinations, {
  BestCombinations,
  SORTING_OPTIONS,
} from '../bestCombinations';
import findProgramSections from '../programSections';

// `new Oscar(...)` gets the entirety of the crawler JSON data from Course Explorer
type OscarConstructionDate = CrawlerTermData;

export default class Oscar {
  periods: (Period | undefined)[];

  dateRanges: DateRange[];

  scheduleTypes: string[];

  locations: (Location | null)[];

  updatedAt: Date;

  version: number;

  courses: Course[];

  courseMap: Record<string, Course>;

  crnMap: Record<string, Section>;

  /**
   * @param isPartial - Whether `data` has only some of the term's courses
   * (see `useDownloadSampleOscar`)
   */
  constructor(
    data: OscarConstructionDate,
    public term: string,
    public isPartial = false
  ) {
    const { courses, caches, updatedAt, version } = data;

    this.periods = caches.periods.map((period, i) => {
      if (period === 'TBA') {
        return undefined;
      }

      // ARRANGED times are stored with start: -1, end: -1 as a marker
      if (period === 'ARRANGED') {
        return { start: -1, end: -1 };
      }

      const periodSegments = period.split(' - ');
      if (periodSegments.length !== 2) {
        softError(
          new ErrorWithFields({
            message: 'period did not follow expected format',
            fields: {
              period,
              cacheIndex: i,
              term: this.term,
            },
          })
        );
        return undefined;
      }

      const [start, end] = periodSegments as [string, string];
      return {
        start: stringToTime(start),
        end: stringToTime(end),
      };
    });

    this.dateRanges = caches.dateRanges.map((dateRange, i) => {
      let segments = dateRange.split(' - ');
      if (segments.length !== 2) {
        softError(
          new ErrorWithFields({
            message: 'date range did not follow expected format',
            fields: {
              dateRange,
              cacheIndex: i,
              term: this.term,
            },
          })
        );
        // We need some fallback here
        segments = ['1/1/1970', '1/2/1970'];
      }

      const [from, to] = segments.map((v) => new Date(v)) as [Date, Date];
      from.setHours(0);
      to.setHours(23, 59, 59, 999);
      return { from, to };
    });

    this.scheduleTypes = caches.scheduleTypes;
    // The crawler stores places it has no coordinates for (like online or
    // "TBA") with `null` coordinates
    this.locations = caches.locations.map(({ lat, long }) =>
      lat === null || long === null ? null : { lat, long }
    );
    this.updatedAt = new Date(updatedAt);
    this.version = version;

    this.courses = Object.entries(courses).flatMap(([courseId, source]) => {
      try {
        return [new Course(this, courseId, source)];
      } catch (err) {
        softError(
          new ErrorWithFields({
            message: 'could not initialize Course bean',
            fields: {
              courseId,
              source,
              term: this.term,
            },
          })
        );
        return [];
      }
    });

    this.courseMap = {};
    this.crnMap = {};
    this.courses.forEach((course) => {
      this.courseMap[course.id] = course;
      course.sections.forEach((section) => {
        this.crnMap[section.crn] = section;
      });
    });
  }

  findCourse(courseId: string): Course | undefined {
    return this.courseMap[courseId];
  }

  findSection(crn: string): Section | undefined {
    return this.crnMap[crn];
  }

  /** Gets the best combinations according to a sorting option */
  getBestCombinations(
    desiredCourses: readonly string[],
    pinnedCrns: readonly string[],
    excludedCrns: readonly string[],
    events: Immutable<Event[]>,
    sortingOptionIndex: number,
    limit: number
  ): BestCombinations {
    const sortingOption = SORTING_OPTIONS[sortingOptionIndex];
    if (sortingOption === undefined) {
      throw new ErrorWithFields({
        message: `sorting option index was out of bounds`,
        fields: {
          sortingOptionIndex,
          actualSortingOptionsLength: SORTING_OPTIONS.length,
          term: this.term,
        },
      });
    }
    const programSections = findProgramSections(
      desiredCourses.flatMap((courseId) => this.findCourse(courseId) ?? []),
      pinnedCrns.flatMap((crn) => this.findSection(crn) ?? []),
      excludedCrns
    );
    return findBestCombinations({
      oscar: this,
      desiredCourses,
      pinnedCrns,
      excludedCrns: [...excludedCrns, ...programSections.map(({ crn }) => crn)],
      events,
      ranking: sortingOption.ranking,
      limit,
    });
  }
}

/**
 * Create an empty instance of the Course Explorer data bean
 * to use as the default context value
 */
export const EMPTY_OSCAR = new Oscar(
  {
    courses: {},
    caches: {
      periods: [],
      dateRanges: [],
      scheduleTypes: [],
      campuses: [],
      attributes: [],
      gradeBases: [],
      locations: [],
      finalDates: [],
      finalTimes: [],
      fullCourseNames: {},
    },
    // This converts the Date to the expected string
    // that it serializes to in the crawler
    updatedAt: JSON.parse(JSON.stringify(new Date())) as string,
    version: 1,
  },
  '197008'
);
