import { Immutable } from 'immer';

import { DAYS } from '../constants';
import { Event, Meeting } from '../types';
import {
  hasConflictBetween,
  hasConflictBetweenSectionAndEvent,
  isAtSameTime,
} from '../utils/misc';
import type { Course, Oscar, Section } from './beans';

// A handful of ordinary intro courses have millions of valid combinations
// (PHYS 211 + MATH 231 + CS 128 has over 10 million), so building all of them
// just to sort them runs the tab out of memory. This file finds the best ones
// directly with a "branch and bound" search:
//  - it picks sections course by course, like `getAllCombinations`,
//    and keeps track of when each day starts and ends so far;
//  - at every step it works out the best score that any schedule containing
//    the sections picked so far could still get,
//    and gives up on them if that can't make it into the results.
//
// The results are the same as sorting everything and taking the first `limit`,
// including the order of ties. `bestCombinations.test.ts` checks that against
// `getAllCombinations`, a simple version of the same rules for tests.

/**
 * What a sorting option compares. Lower is always better:
 *  - `totalSpan`: time from the first class to the last class of each day
 *  - `averageEnd`: average time that the last class of each day ends
 *  - `averageStart`: average time that the first class of each day starts,
 *    negated so that later is better
 */
export type Ranking = 'totalSpan' | 'averageEnd' | 'averageStart';

/** Schedules store the index of one of these, so the order can't change */
export const SORTING_OPTIONS: { label: string; ranking: Ranking }[] = [
  { label: 'Most Compact', ranking: 'totalSpan' },
  { label: 'Earliest Ending', ranking: 'averageEnd' },
  { label: 'Latest Beginning', ranking: 'averageStart' },
];

// How many times the search may look at a section or add a schedule
// before it settles for what it has. Finding schedules is NP-hard,
// so this is what guarantees that the page never freezes,
// whatever courses are picked. It takes around a quarter of a second.
const MAX_WORK = 10000000;
// Adding a schedule is about this much slower than looking at a section
const WORK_PER_RESULT = 50;

// How far above the best possible score to look at first, in minutes.
// If there aren't enough schedules in that range, the range is widened.
const INITIAL_RANGE: Record<Ranking, number> = {
  totalSpan: 60,
  averageEnd: 15,
  averageStart: 15,
};

const MAX_RANGE = 7 * 24 * 60;

const ALL_DAYS = [...DAYS, 'S', 'U'];
const DAY_COUNT = ALL_DAYS.length;

export type BestCombinations = {
  /** The CRNs to add for each schedule, from best to worst */
  crnsList: string[][];
  /** Whether there are (or may be) other schedules that aren't in the list */
  hasMore: boolean;
};

/** When the first class starts and the last class ends on each day */
type DayRanges = { starts: Float64Array; ends: Float64Array };

type Interval = { day: number; start: number; end: number };

/**
 * Sections that are interchangeable,
 * since they meet at the same times and in the same weeks
 */
type Choice = {
  /**
   * The position of each section among its alternatives, and its CRN
   * (or `null` if it is already pinned), from first to last
   */
  members: { order: number; crn: string | null }[];
  section: Section;
  ranges: DayRanges;
  /** Class time, without any overlaps */
  intervals: Interval[];
  /** Position in the `blocked` bit sets */
  index: number;
};

/**
 * One way to take a course:
 * exactly one choice has to be picked from each of the groups
 * (e.g. a specific lecture, any of its discussions, and any of its labs).
 */
type Branch = {
  groups: Choice[][];
  /** Whether choices from different groups can be at the same time */
  canOverlap: boolean;
};

type CourseOptions = {
  course: Course;
  branches: Branch[];
  /** Where the sections of this course go in `Result.path` */
  firstSlot: number;
};

type Result = {
  score: number;
  /**
   * The position of each section among its alternatives, by course.
   * `getAllCombinations` lists schedules in the order of their paths.
   */
  path: number[];
  crns: string[];
};

function getDayRanges(
  meetings: readonly (Meeting | Immutable<Event>)[]
): DayRanges {
  const starts = new Float64Array(DAY_COUNT).fill(Infinity);
  const ends = new Float64Array(DAY_COUNT).fill(-Infinity);
  meetings.forEach(({ period, days }) => {
    // Some classes with an arranged time (-1) do have days
    if (period === undefined || period.start < 0) return;
    days.forEach((dayName) => {
      const day = ALL_DAYS.indexOf(dayName);
      if (day === -1) return;
      starts[day] = Math.min(starts[day] as number, period.start);
      ends[day] = Math.max(ends[day] as number, period.end);
    });
  });
  return { starts, ends };
}

function getIntervals(section: Section): Interval[] {
  const intervals: Interval[] = [];
  ALL_DAYS.forEach((dayName, day) => {
    const periods = section.meetings
      .flatMap(({ period, days }) =>
        period !== undefined && days.includes(dayName) ? [period] : []
      )
      .sort((a, b) => a.start - b.start);
    let lastEnd = -Infinity;
    periods.forEach((period) => {
      const start = Math.max(period.start, lastEnd);
      if (period.end <= start) return;
      intervals.push({ day, start, end: period.end });
      lastEnd = period.end;
    });
  });
  return intervals;
}

function getTimeKey(section: Section): string {
  return section.meetings
    .flatMap(({ period, days, dateRange }) => {
      if (period === undefined) return [];
      const dates = dateRange ? [dateRange.from, dateRange.to].map(Number) : [];
      return days.map((day) =>
        [`${day}${period.start}-${period.end}`, ...dates].join('/')
      );
    })
    .sort()
    .join();
}

function areAtSameTime(a: Section, b: Section): boolean {
  return a.meetings.some((meetingA) =>
    b.meetings.some((meetingB) => isAtSameTime(meetingA, meetingB))
  );
}

function comparePaths(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    const difference = (a[i] as number) - (b[i] as number);
    if (difference !== 0) return difference;
  }
  return 0;
}

function sortByCost<T>(items: T[], getCost: (item: T) => number): T[] {
  return items
    .map((item) => ({ item, cost: getCost(item) }))
    .sort((a, b) => (a.cost < b.cost ? -1 : a.cost > b.cost ? 1 : 0))
    .map(({ item }) => item);
}

function calculateScore(ranking: Ranking, { starts, ends }: DayRanges): number {
  let total = 0;
  let dayCount = 0;
  for (let day = 0; day < DAY_COUNT; day++) {
    const start = starts[day] as number;
    const end = ends[day] as number;
    if (start !== Infinity) {
      dayCount += 1;
      if (ranking === 'totalSpan') total += end - start;
      else if (ranking === 'averageEnd') total += end;
      else total -= start;
    }
  }
  if (ranking === 'totalSpan') return total;
  // Schedules without any meeting times go last
  return dayCount === 0 ? Infinity : total / dayCount;
}

/** Whether every choice of a lab for this lecture is at the same time as it */
function isAlwaysAtSameTime(lecture: Section, lab: Section): boolean {
  return lecture.labGroups.some(
    (labs) =>
      labs.includes(lab) &&
      labs.every((other) => hasConflictBetween(lecture, other))
  );
}

/**
 * Whether the times of two sections don't fit together. A lecture and its lab
 * are only fine at the same time if there is no other lab for it. That's the
 * case in ME 470, where students get an exception to register for both.
 */
export function isClash(a: Section, b: Section): boolean {
  return (
    hasConflictBetween(a, b) &&
    !isAlwaysAtSameTime(a, b) &&
    !isAlwaysAtSameTime(b, a)
  );
}

/**
 * Whether a section doesn't fit a selected one. If none of the lectures of a
 * selected lab fit it, they are kept, since there is no other choice.
 * That's the case for ECE 484 ONL, which is held during its own lecture.
 */
export function isClashWithPinned(pinned: Section, section: Section): boolean {
  if (!isClash(pinned, section)) return false;
  const lectures = (pinned.course.onlyLectures ?? []).filter((lecture) =>
    lecture.labGroups.flat().includes(pinned)
  );
  return (
    !lectures.includes(section) ||
    lectures.some((lecture) => !isClash(pinned, lecture))
  );
}

/**
 * Lists every way to take a course, in the same order
 * (and with the same rules) as `getAllCombinations`.
 */
function getBranches(
  course: Course,
  isPinned: (section: Section) => boolean,
  isIncluded: (section: Section) => boolean,
  fitsPinned: (section: Section) => boolean,
  registerChoice: (section: Section) => Omit<Choice, 'members'>
): Branch[] {
  const makeGroup = (sections: Section[], firstOrder = 0): Choice[] => {
    const choices = new Map<string, Choice>();
    sections.forEach((section, i) => {
      const crn = isPinned(section) ? null : section.crn;
      const key = `${String(crn === null)}${getTimeKey(section)}`;
      const member = { order: firstOrder + i, crn };
      const choice = choices.get(key);
      if (choice) choice.members.push(member);
      else {
        choices.set(key, { ...registerChoice(section), members: [member] });
      }
    });
    return Array.from(choices.values());
  };
  const makeBranch = (groups: Choice[][]): Branch[] => {
    if (groups.some((group) => group.length === 0)) return [];
    const canOverlap = groups.some((group, i) =>
      groups
        .slice(i + 1)
        .some((otherGroup) =>
          group.some((a) =>
            otherGroup.some(
              (b) =>
                areAtSameTime(a.section, b.section) &&
                !isClash(a.section, b.section)
            )
          )
        )
    );
    return [{ groups, canOverlap }];
  };

  if (!course.hasLab) {
    if (course.sections.some(isPinned)) return makeBranch([]);
    const sections = Object.values(course.sectionGroups ?? {}).flatMap(
      (sectionGroup) => sectionGroup.sections.find(isIncluded) ?? []
    );
    return makeBranch([makeGroup(sections.filter(fitsPinned))]);
  }

  const onlyLectures = course.onlyLectures ?? [];
  const onlyLabs = course.onlyLabs ?? [];
  const allInOnes = course.allInOnes ?? [];
  if (allInOnes.some(isPinned)) return makeBranch([]);

  const getLectureBranch = (lecture: Section, order: number): Branch[] => {
    if (!isPinned(lecture) && !fitsPinned(lecture)) return [];
    // Selected labs that go with another lecture
    const otherPinnedLabs = onlyLabs.filter(
      (lab) => isPinned(lab) && !lecture.labGroups.flat().includes(lab)
    );
    if (otherPinnedLabs.length > 0) {
      if (!isPinned(lecture)) return [];
      // Both are selected, so don't add another lab
      return makeBranch([makeGroup([lecture], order)]);
    }

    const labGroups = lecture.labGroups
      .map((labs) => labs.filter(isIncluded))
      .filter((labs) => labs.length > 0);
    if (labGroups.length === 0 && lecture.labGroups.length > 0) return [];
    return makeBranch([
      makeGroup([lecture], order),
      ...labGroups.map((labs) => {
        const pinned = labs.filter(isPinned);
        return makeGroup((pinned.length ? pinned : labs).filter(fitsPinned));
      }),
    ]);
  };

  const pinnedLecture = onlyLectures.find(isPinned);
  if (pinnedLecture) return getLectureBranch(pinnedLecture, 0);
  const branches = onlyLectures.filter(isIncluded).flatMap(getLectureBranch);
  if (onlyLabs.some(isPinned)) return branches;
  return [
    ...branches,
    ...makeBranch([
      makeGroup(
        allInOnes.filter(isIncluded).filter(fitsPinned),
        onlyLectures.length
      ),
    ]),
  ];
}

/**
 * Finds the `limit` best schedules that take all of the desired courses,
 * except for those that have no sections or aren't in Course Explorer any more.
 */
export default function findBestCombinations({
  oscar,
  desiredCourses,
  pinnedCrns,
  excludedCrns,
  events,
  ranking,
  limit,
  maxWork = MAX_WORK,
}: {
  oscar: Oscar;
  desiredCourses: readonly string[];
  pinnedCrns: readonly string[];
  excludedCrns: readonly string[];
  events: Immutable<Event[]>;
  ranking: Ranking;
  limit: number;
  maxWork?: number;
}): BestCombinations {
  const pinnedSections = pinnedCrns.flatMap(
    (crn) => oscar.findSection(crn) ?? []
  );
  const pinnedSet = new Set(pinnedCrns);
  const excludedSet = new Set(excludedCrns);

  const choices: Omit<Choice, 'members'>[] = [];
  const choiceByCrn = new Map<string, Omit<Choice, 'members'>>();
  const registerChoice = (section: Section): Omit<Choice, 'members'> => {
    let choice = choiceByCrn.get(section.crn);
    if (choice === undefined) {
      choice = {
        section,
        ranges: getDayRanges(section.meetings),
        intervals: getIntervals(section),
        index: choices.length,
      };
      choices.push(choice);
      choiceByCrn.set(section.crn, choice);
    }
    return choice;
  };

  const courses: CourseOptions[] = [];
  let slotCount = 0;
  // There is nothing to choose for courses that were cancelled, or that are
  // listed without any sections. The course list says so.
  const offeredCourses = desiredCourses
    .flatMap((courseId) => oscar.findCourse(courseId) ?? [])
    .filter((course) => course.sections.length > 0);
  for (const course of offeredCourses) {
    const branches = getBranches(
      course,
      (section) => pinnedSet.has(section.crn),
      (section) => !excludedSet.has(section.crn),
      // Selected sections of the same course are kept even if they overlap
      (section) =>
        !pinnedSections.some(
          (pinned) =>
            !(pinned.course === section.course && pinnedSet.has(section.crn)) &&
            isClashWithPinned(pinned, section)
        ) &&
        !events.some((event) =>
          hasConflictBetweenSectionAndEvent(section, event)
        ),
      registerChoice
    );
    if (branches.length === 0) return { crnsList: [], hasMore: false };
    courses.push({ course, branches, firstSlot: slotCount });
    slotCount += Math.max(...branches.map(({ groups }) => groups.length));
  }
  // Start with the courses that have the fewest options,
  // so that it's clear early on when they don't fit together
  const countChoices = ({ branches }: CourseOptions): number =>
    branches.reduce(
      (total, { groups }) =>
        total + groups.reduce((product, group) => product * group.length, 1),
      0
    );
  courses.sort((a, b) => countChoices(a) - countChoices(b));

  // Bit sets of the choices that each choice conflicts with.
  // Pinned sections are kept even if they overlap with each other,
  // and the sections that don't fit them have already been left out.
  const wordCount = Math.ceil(choices.length / 32);
  const conflicts = choices.map(() => new Int32Array(wordCount));
  const setBit = (bits: Int32Array, index: number): void => {
    bits[index >> 5] = (bits[index >> 5] as number) | (1 << (index & 31));
  };
  const hasBit = (bits: Int32Array, index: number): boolean =>
    ((bits[index >> 5] as number) & (1 << (index & 31))) !== 0;
  const unpinnedChoices = choices.filter(
    ({ section }) => !pinnedSet.has(section.crn)
  );
  // Courses with classes that are at the same time as those of another course
  // without a conflict, because they are in different halves of the term
  const coursesSharingTime = new Set<Course>();
  unpinnedChoices.forEach((a, i) => {
    unpinnedChoices.slice(i + 1).forEach((b) => {
      if (!isClash(a.section, b.section)) {
        if (
          a.section.course !== b.section.course &&
          areAtSameTime(a.section, b.section)
        ) {
          coursesSharingTime.add(a.section.course).add(b.section.course);
        }
        return;
      }
      setBit(conflicts[a.index] as Int32Array, b.index);
      setBit(conflicts[b.index] as Int32Array, a.index);
    });
  });

  // The earliest that a day could end (or the latest it could start),
  // as the best case for days that don't have any classes yet
  const bestNewDays = ALL_DAYS.map((_, day) =>
    choices.reduce((best, { ranges }) => {
      if (ranges.starts[day] === Infinity) return best;
      const value =
        ranking === 'averageEnd'
          ? (ranges.ends[day] as number)
          : -(ranges.starts[day] as number);
      return Math.min(best, value);
    }, Infinity)
  );
  const newDaysByValue = ALL_DAYS.map((_, day) => day).sort(
    (a, b) => (bestNewDays[a] as number) - (bestNewDays[b] as number)
  );

  /** The best average possible after adding any classes to both ranges */
  const getBestAverage = (a: DayRanges, b: DayRanges): number => {
    let total = 0;
    let dayCount = 0;
    for (let day = 0; day < DAY_COUNT; day++) {
      const start = Math.min(a.starts[day] as number, b.starts[day] as number);
      if (start !== Infinity) {
        dayCount += 1;
        total +=
          ranking === 'averageEnd'
            ? Math.max(a.ends[day] as number, b.ends[day] as number)
            : -start;
      }
    }
    // An extra day only helps while it is better than the current average
    for (let i = 0; i < DAY_COUNT; i++) {
      const day = newDaysByValue[i] as number;
      const value = bestNewDays[day] as number;
      if (value === Infinity) break;
      if (dayCount > 0 && value >= total / dayCount) break;
      if (a.starts[day] === Infinity && b.starts[day] === Infinity) {
        dayCount += 1;
        total += value;
      }
    }
    return dayCount === 0 ? -Infinity : total / dayCount;
  };

  const merge = (a: DayRanges, b: DayRanges, into: DayRanges): void => {
    for (let day = 0; day < DAY_COUNT; day++) {
      const startA = a.starts[day] as number;
      const startB = b.starts[day] as number;
      const endA = a.ends[day] as number;
      const endB = b.ends[day] as number;
      into.starts[day] = startA < startB ? startA : startB;
      into.ends[day] = endA > endB ? endA : endB;
    }
  };

  /**
   * How much a choice adds to the total span at the very least,
   * or the best average that is possible with it.
   */
  const getChoiceCost = (choice: Choice, ranges: DayRanges): number => {
    if (ranking !== 'totalSpan') return getBestAverage(ranges, choice.ranges);
    // Class time outside of the current ranges has to make them longer
    let cost = 0;
    for (let i = 0; i < choice.intervals.length; i++) {
      const { day, start, end } = choice.intervals[i] as Interval;
      const dayStart = ranges.starts[day] as number;
      const dayEnd = ranges.ends[day] as number;
      if (dayStart === Infinity) cost += end - start;
      else {
        if (start < dayStart) cost += Math.min(end, dayStart) - start;
        if (end > dayEnd) cost += end - Math.max(start, dayEnd);
      }
    }
    return cost;
  };

  /**
   * The cost of the cheapest choice in a group,
   * or `Infinity` if they are all blocked.
   * Costs up to `floor` don't make a difference, so it stops at those.
   */
  const getGroupCost = (
    group: Choice[],
    ranges: DayRanges,
    blocked: Int32Array,
    floor: number
  ): number => {
    let best = Infinity;
    for (let i = 0; i < group.length; i++) {
      const choice = group[i] as Choice;
      work += 1;
      if (!hasBit(blocked, choice.index)) {
        best = Math.min(best, getChoiceCost(choice, ranges));
        if (best <= floor) break;
      }
    }
    return best;
  };

  const getBranchCost = (
    { groups, canOverlap }: Branch,
    firstGroup: number,
    ranges: DayRanges,
    blocked: Int32Array,
    floor: number
  ): number => {
    let cost = floor;
    for (let i = firstGroup; i < groups.length; i++) {
      const groupCost = getGroupCost(
        groups[i] as Choice[],
        ranges,
        blocked,
        floor
      );
      if (groupCost === Infinity) return Infinity;
      cost =
        ranking === 'totalSpan' && !canOverlap
          ? cost + groupCost
          : Math.max(cost, groupCost);
    }
    return cost;
  };

  /**
   * A score that no schedule containing the current sections can beat,
   * or `Infinity` if there is a course that doesn't fit anymore.
   */
  const getBestPossibleScore = (
    courseIndex: number,
    branch: Branch | null,
    groupIndex: number,
    ranges: DayRanges,
    blocked: Int32Array
  ): number => {
    // Classes of different courses are usually never at the same time,
    // so the time that each of them adds to the total span can be summed up.
    // Of the ones that can share a time, only the longest one counts.
    // For averages, all we know is that every course has to fit in somehow.
    let best =
      ranking === 'totalSpan'
        ? calculateScore(ranking, ranges)
        : getBestAverage(ranges, ranges);
    let sharedCost = 0;
    const addCost = (course: Course, cost: number): void => {
      if (ranking !== 'totalSpan') best = Math.max(best, cost);
      else if (!coursesSharingTime.has(course)) best += cost;
      else if (cost > sharedCost) {
        best += cost - sharedCost;
        sharedCost = cost;
      }
    };
    const getFloor = (): number => (ranking === 'totalSpan' ? 0 : best);
    if (branch !== null) {
      addCost(
        (courses[courseIndex] as CourseOptions).course,
        getBranchCost(branch, groupIndex, ranges, blocked, getFloor())
      );
    }
    const nextCourse = branch === null ? courseIndex : courseIndex + 1;
    for (let i = nextCourse; i < courses.length; i++) {
      if (best > scoreLimit) return best;
      const floor = getFloor();
      const { course, branches } = courses[i] as CourseOptions;
      let courseCost = Infinity;
      for (let j = 0; j < branches.length && courseCost > floor; j++) {
        courseCost = Math.min(
          courseCost,
          getBranchCost(branches[j] as Branch, 0, ranges, blocked, floor)
        );
      }
      addCost(course, courseCost);
    }
    return best;
  };

  // The search state.
  // The search uses plain loops, since the build turns `for...of` loops
  // into code for older browsers that is several times slower.
  let work = 0;
  let workLimit = maxWork;
  let scoreLimit = Infinity;
  let results: Result[] = [];
  // Whether schedules were left out because of `scoreLimit`, or due to `limit`
  let hasSkippedScores = false;
  let hasSkippedResults = false;
  // Whether to try the choices that look best first, instead of in order
  let isGreedy = false;
  // The worst schedule to keep, once there are enough of them
  let worst: Result | null = null;
  const picked: { choice: Choice; slot: number }[] = [];
  // The first path with the picked sections. The slots of sections
  // that haven't been picked yet are 0, which is the lowest they can be.
  const firstPath = new Array<number>(slotCount).fill(0);
  // Reuse the same memory for every section tried at the same depth
  const rangesAt = Array.from({ length: slotCount + 1 }, () =>
    getDayRanges([])
  );
  const blockedAt = rangesAt.map(() => new Int32Array(wordCount));
  rangesAt[0] = getDayRanges([
    ...pinnedSections.flatMap(({ meetings }) => meetings),
    ...events,
  ]);

  /** Whether a schedule comes after all of the ones to keep */
  const isTooLate = (score: number, path: readonly number[]): boolean =>
    worst !== null &&
    (score > worst.score ||
      (score === worst.score && comparePaths(path, worst.path) > 0));

  const trimResults = (): void => {
    results.sort((a, b) =>
      a.score === b.score
        ? comparePaths(a.path, b.path)
        : a.score < b.score
        ? -1
        : 1
    );
    // The last resort search below can find the same schedules again
    results = results.filter(({ path }, i) => {
      const previous = results[i - 1];
      return previous === undefined || comparePaths(path, previous.path) !== 0;
    });
    if (results.length > limit) hasSkippedResults = true;
    results = results.slice(0, limit);
    if (results.length === limit) worst = results[limit - 1] ?? null;
  };

  /** Adds every schedule that uses the picked times */
  const addResults = (score: number): void => {
    const path = [...firstPath];
    const crns = new Array<string | null>(slotCount).fill(null);
    const expand = (depth: number): boolean => {
      if (isTooLate(score, path)) {
        hasSkippedResults = true;
        return false;
      }
      const next = picked[depth];
      if (next === undefined) {
        work += WORK_PER_RESULT;
        results.push({
          score,
          path: [...path],
          crns: crns.flatMap((crn) => crn ?? []),
        });
        if (results.length >= 2 * limit) trimResults();
        return true;
      }
      const { slot, choice } = next;
      const firstOrder = path[slot] as number;
      // Members are in order, so once one is too late, the rest are as well
      choice.members.every(({ order, crn }) => {
        path[slot] = order;
        crns[slot] = crn;
        return work < workLimit && expand(depth + 1);
      });
      path[slot] = firstOrder;
      return !isTooLate(score, path);
    };
    expand(0);
  };

  const search = (
    courseIndex: number,
    branch: Branch | null,
    groupIndex: number
  ): void => {
    const depth = picked.length;
    const ranges = rangesAt[depth] as DayRanges;
    const blocked = blockedAt[depth] as Int32Array;

    if (branch === null || groupIndex === branch.groups.length) {
      const nextCourse = branch === null ? courseIndex : courseIndex + 1;
      if (nextCourse === courses.length) {
        const score = calculateScore(ranking, ranges);
        if (score > scoreLimit) hasSkippedScores = true;
        else addResults(score);
        return;
      }
      const { branches } = courses[nextCourse] as CourseOptions;
      const getCost = (nextBranch: Branch): number =>
        getBranchCost(
          nextBranch,
          0,
          ranges,
          blocked,
          ranking === 'totalSpan' ? 0 : -Infinity
        );
      (isGreedy ? sortByCost(branches, getCost) : branches).forEach(
        (nextBranch) => search(nextCourse, nextBranch, 0)
      );
      return;
    }

    const { firstSlot } = courses[courseIndex] as CourseOptions;
    const slot = firstSlot + groupIndex;

    const nextRanges = rangesAt[depth + 1] as DayRanges;
    const nextBlocked = blockedAt[depth + 1] as Int32Array;
    const group = branch.groups[groupIndex] as Choice[];
    const orderedGroup = isGreedy
      ? sortByCost(group, (choice) => getChoiceCost(choice, ranges))
      : group;
    for (let i = 0; i < orderedGroup.length; i++) {
      const choice = orderedGroup[i] as Choice;
      if (work >= workLimit) return;
      work += 1;
      if (!hasBit(blocked, choice.index)) {
        merge(ranges, choice.ranges, nextRanges);
        const conflictBits = conflicts[choice.index] as Int32Array;
        for (let word = 0; word < wordCount; word++) {
          nextBlocked[word] =
            (blocked[word] as number) | (conflictBits[word] as number);
        }
        picked.push({ choice, slot });
        firstPath[slot] = choice.members[0]?.order ?? 0;
        const bestPossible = getBestPossibleScore(
          courseIndex,
          branch,
          groupIndex + 1,
          nextRanges,
          nextBlocked
        );
        if (bestPossible === Infinity) {
          // Some course doesn't fit anymore
        } else if (bestPossible > scoreLimit) hasSkippedScores = true;
        else if (isTooLate(bestPossible, firstPath)) hasSkippedResults = true;
        else search(courseIndex, branch, groupIndex + 1);
        picked.pop();
        firstPath[slot] = 0;
      }
    }
  };

  // Look for schedules that are close to the best possible score first,
  // since a low limit rules out most of the others right away
  const runSearch = (nextScoreLimit: number): void => {
    scoreLimit = nextScoreLimit;
    worst = null;
    hasSkippedScores = false;
    hasSkippedResults = false;
    search(0, null, 0);
    trimResults();
  };
  const bestPossibleScore = getBestPossibleScore(
    0,
    null,
    0,
    rangesAt[0],
    blockedAt[0] as Int32Array
  );
  let range = INITIAL_RANGE[ranking];
  do {
    results = [];
    runSearch(
      bestPossibleScore === -Infinity ? Infinity : bestPossibleScore + range
    );
    range = range > MAX_RANGE ? Infinity : range * 1.5;
  } while (hasSkippedScores && results.length < limit && work < workLimit);

  const ranOutOfWork = work >= workLimit;
  if (ranOutOfWork && results.length < limit) {
    // Not enough was found in time, so fill up the list with decent schedules
    isGreedy = true;
    workLimit = work + maxWork / 4;
    runSearch(Infinity);
  }

  return {
    crnsList: results.map(({ crns }) => crns),
    hasMore: ranOutOfWork || hasSkippedScores || hasSkippedResults,
  };
}
