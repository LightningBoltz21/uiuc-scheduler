import { Immutable } from 'immer';

import { Course, Section, SortingOption } from '.';
import {
  hasConflictBetween,
  hasConflictBetweenSectionAndEvent,
  stringToTime,
} from '../../utils/misc';
import {
  Combination,
  Period,
  DateRange,
  Location,
  CrawlerTermData,
  Event,
  Meeting,
} from '../../types';
import { ErrorWithFields, softError } from '../../log';
import findBestCombinations, { BestCombinations } from '../bestCombinations';

// `new Oscar(...)` gets the entirety of the crawler JSON data from Course Explorer
type OscarConstructionDate = CrawlerTermData;

export default class Oscar {
  periods: (Period | undefined)[];

  dateRanges: DateRange[];

  finalDates: Date[];

  finalTimes: (Period | null)[];

  scheduleTypes: string[];

  campuses: string[];

  attributes: string[];

  gradeBases: string[];

  locations: (Location | null)[];

  updatedAt: Date;

  version: number;

  courses: Course[];

  courseMap: Record<string, Course>;

  crnMap: Record<string, Section>;

  sortingOptions: SortingOption[];

  constructor(data: OscarConstructionDate, public term: string) {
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

    this.finalTimes =
      caches.finalTimes === undefined
        ? []
        : caches.finalTimes.map((finalTime, i) => {
            if (finalTime === 'TBA') return null;
            const finalSegments = finalTime.split(' - ');
            if (finalSegments.length !== 2) {
              softError(
                new ErrorWithFields({
                  message: 'finalTime did not follow expected format',
                  fields: {
                    finalTime,
                    cacheIndex: i,
                    term: this.term,
                  },
                })
              );
              return null;
            }

            const [start, end] = finalSegments as [string, string];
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

    this.finalDates =
      caches.finalDates === undefined
        ? []
        : caches.finalDates?.map((date) => {
            return new Date(date);
          });

    this.scheduleTypes = caches.scheduleTypes;
    this.campuses = caches.campuses;
    this.attributes = caches.attributes;
    this.gradeBases = caches.gradeBases;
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

    this.sortingOptions = [
      new SortingOption('Most Compact', 'totalSpan', (combination, events) => {
        const { startMap, endMap } = combination;

        const eventStartMap = new Map<string, number>();
        const eventEndMap = new Map<string, number>();
        events.forEach((event) => {
          const { start, end } = event.period;
          for (const day of event.days) {
            if (!eventStartMap.has(day)) {
              eventStartMap.set(day, start);
            }
            eventStartMap.set(
              day,
              Math.min(start, eventStartMap.get(day) ?? Infinity)
            );

            if (!eventEndMap.has(day)) {
              eventEndMap.set(day, end);
            }
            eventEndMap.set(day, Math.max(end, eventEndMap.get(day) ?? -1));
          }
        });
        const diffs = Object.keys(startMap).map((day) => {
          let end = endMap[day];
          let start = startMap[day];
          if (end == null || start == null) return 0;
          end = Math.max(end, eventEndMap.get(day) ?? -1);
          start = Math.min(start, eventStartMap.get(day) ?? Infinity);

          return end - start;
        });
        const sum = diffs.reduce((tot, min) => tot + min, 0);
        return +sum;
      }),
      new SortingOption('Earliest Ending', 'averageEnd', (combination) => {
        const { endMap } = combination;
        const ends = Object.values(endMap);
        const sum = ends.reduce<number>((tot, end) => tot + (end ?? 0), 0);
        const avg = sum / ends.length;
        return +avg;
      }),
      new SortingOption('Latest Beginning', 'averageStart', (combination) => {
        const { startMap } = combination;
        const starts = Object.values(startMap);
        const sum = starts.reduce<number>((tot, min) => tot + (min ?? 0), 0);
        const avg = sum / starts.length;
        return -avg;
      }),
    ];
  }

  findCourse(courseId: string): Course | undefined {
    return this.courseMap[courseId];
  }

  findSection(crn: string): Section | undefined {
    return this.crnMap[crn];
  }

  /**
   * Gets the best combinations according to a sorting option.
   * This is the same as the start of the sorted list of all combinations,
   * but unlike `getCombinations`, it is fast no matter how many there are.
   */
  getBestCombinations(
    desiredCourses: readonly string[],
    pinnedCrns: readonly string[],
    excludedCrns: readonly string[],
    events: Immutable<Event[]>,
    sortingOptionIndex: number,
    limit: number
  ): BestCombinations {
    return findBestCombinations({
      oscar: this,
      desiredCourses,
      pinnedCrns,
      excludedCrns,
      events,
      ranking: this.getSortingOption(sortingOptionIndex).ranking,
      limit,
    });
  }

  /**
   * Gets every single combination. There can be many millions of them,
   * so the app uses `getBestCombinations` instead. This is the simple version
   * of the same rules, which the tests compare it to.
   */
  getCombinations(
    desiredCourses: readonly string[],
    pinnedCrns: readonly string[],
    excludedCrns: readonly string[],
    events: Immutable<Event[]>
  ): Combination[] {
    const crnsList: string[][] = [];
    const dfs = (courseIndex = 0, crns: string[] = []): void => {
      if (courseIndex === desiredCourses.length) {
        crnsList.push(crns);
        return;
      }
      const courseId = desiredCourses[courseIndex];
      if (courseId === undefined) return;
      const course = this.findCourse(courseId);
      if (course === undefined) return;
      const isIncluded = (section: Section): boolean =>
        !excludedCrns.includes(section.crn);
      const isPinned = (section: Section): boolean =>
        pinnedCrns.includes(section.crn);
      // Sections of the same course are never treated as conflicting with
      // each other: UIUC lists some lectures and their discussions/labs in
      // the same time slot (CS 233, PHYS 211), and unpinned sections of a
      // course are not checked against each other either. Checking only the
      // pinned ones made pinning a suggested combination leave zero results.
      const hasConflict = (section: Section): boolean =>
        [...pinnedCrns, ...crns].some((crn) => {
          const crnSection = this.findSection(crn);
          if (crnSection === undefined) return false;
          if (crnSection.course === section.course) return false;
          return hasConflictBetween(crnSection, section);
        }) ||
        events.some((event) =>
          hasConflictBetweenSectionAndEvent(section, event)
        );
      if (course.hasLab) {
        // If a course has a lab, then `onlyLectures`, `onlyLabs`,
        // and `allInOnes` should be non-undefined, but we have to check
        // anyways here to satisfy TypeScript
        const onlyLectures = course.onlyLectures ?? [];
        const onlyLabs = course.onlyLabs ?? [];
        const allInOnes = course.allInOnes ?? [];
        const pinnedOnlyLecture = onlyLectures.find(isPinned);
        const pinnedOnlyLab = onlyLabs.find(isPinned);
        const pinnedAllInOne = allInOnes.find(isPinned);

        const groupLabsByScheduleType = (labs: Section[]): Section[][] => {
          const groups: Record<string, Section[]> = {};
          labs.forEach((lab) => {
            const key = lab.scheduleType || 'unknown';
            const bucket = groups[key] ?? (groups[key] = []);
            bucket.push(lab);
          });
          return Object.values(groups);
        };

        const addLabGroupCombinations = (
          labGroups: Section[][],
          baseCrns: string[]
        ): void => {
          const dfsLabs = (groupIndex: number, nextCrns: string[]): void => {
            if (groupIndex === labGroups.length) {
              dfs(courseIndex + 1, nextCrns);
              return;
            }

            const group = labGroups[groupIndex] ?? [];
            const pinnedLabs = group.filter(isPinned);
            const options = (pinnedLabs.length ? pinnedLabs : group).filter(
              isIncluded
            );

            options.forEach((lab) => {
              if (hasConflict(lab)) return;
              const updatedCrns = isPinned(lab)
                ? nextCrns
                : [...nextCrns, lab.crn];
              dfsLabs(groupIndex + 1, updatedCrns);
            });
          };
          dfsLabs(0, baseCrns);
        };

        const addLectureWithLabs = (lecture: Section): void => {
          if (!isPinned(lecture) && hasConflict(lecture)) return;
          const lectureCrns = isPinned(lecture) ? crns : [...crns, lecture.crn];
          const associatedLabSet = new Set(
            lecture.associatedLabs.map((lab) => lab.crn)
          );
          const labGroups = groupLabsByScheduleType(
            onlyLabs.filter(isIncluded)
          ).map((group) => {
            const associated = group.filter((lab) =>
              associatedLabSet.has(lab.crn)
            );
            return associated.length ? associated : group;
          });
          if (!labGroups.length) return;
          addLabGroupCombinations(labGroups, lectureCrns);
        };

        if (pinnedAllInOne) {
          dfs(courseIndex + 1, crns);
        } else if (pinnedOnlyLecture) {
          addLectureWithLabs(pinnedOnlyLecture);
        } else if (pinnedOnlyLab) {
          onlyLectures.filter(isIncluded).forEach(addLectureWithLabs);
        } else {
          onlyLectures.filter(isIncluded).forEach(addLectureWithLabs);
          allInOnes.filter(isIncluded).forEach((section) => {
            if (hasConflict(section)) return;
            dfs(courseIndex + 1, [...crns, section.crn]);
          });
        }
      } else if (course.sections.some(isPinned)) {
        dfs(courseIndex + 1, crns);
      } else {
        // If a course does not have a lab, then `sectionGroups` should be
        // non-undefined, but we have to check anyways here to satisfy
        // TypeScript
        Object.values(course.sectionGroups ?? {}).forEach((sectionGroup) => {
          if (sectionGroup == null) return;
          const section = sectionGroup.sections.find(isIncluded);
          if (!section || hasConflict(section)) return;
          dfs(courseIndex + 1, [...crns, section.crn]);
        });
      }
    };
    dfs();
    return crnsList.map((crns) => {
      const startMap: Record<string, number> = {};
      const endMap: Record<string, number> = {};
      this.iterateTimeBlocks(
        [...pinnedCrns, ...crns],
        events,
        (day, period) => {
          if (period === undefined) return;
          const end = endMap[day];
          const start = startMap[day];
          if (start == null || start > period.start)
            startMap[day] = period.start;
          if (end == null || end < period.end) endMap[day] = period.end;
        }
      );
      return {
        crns,
        startMap,
        endMap,
      };
    });
  }

  sortCombinations(
    combinations: Combination[],
    sortingOptionIndex: number,
    events: Immutable<Event[]>
  ): Combination[] {
    const sortingOption = this.getSortingOption(sortingOptionIndex);
    return combinations
      .map((combination) => ({
        ...combination,
        factor: sortingOption.calculateFactor(combination, events),
      }))
      .sort((a, b) => a.factor - b.factor);
  }

  private getSortingOption(sortingOptionIndex: number): SortingOption {
    const sortingOption = this.sortingOptions[sortingOptionIndex];
    if (sortingOption === undefined) {
      throw new ErrorWithFields({
        message: `sorting option index was out of bounds`,
        fields: {
          sortingOptionIndex,
          actualSortingOptionsLength: this.sortingOptions.length,
          term: this.term,
        },
      });
    }
    return sortingOption;
  }

  iterateTimeBlocks(
    crns: string[],
    events: Immutable<Event[]>,
    callback: (day: string, period: Period | undefined) => void
  ): void {
    const meetingCallback = (meeting: Meeting | Immutable<Event>): void =>
      meeting.period &&
      meeting.days.forEach((day) => {
        callback(day, meeting.period);
      });

    crns.forEach((crn) => {
      const section = this.findSection(crn);
      if (section !== undefined) {
        section.meetings.forEach(meetingCallback);
      }
    });

    events.forEach((event) => {
      if (event !== undefined) meetingCallback(event);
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
