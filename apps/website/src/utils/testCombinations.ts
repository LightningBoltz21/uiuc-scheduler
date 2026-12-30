// A simple schedule generator, for tests to compare the real one to

import { Section } from '../data/beans';
import Oscar from '../data/beans/Oscar';
import { Ranking } from '../data/bestCombinations';
import { Event } from '../types';
import { hasConflictBetween, hasConflictBetweenSectionAndEvent } from './misc';

/**
 * Gets every single combination, with the same rules as
 * `findBestCombinations`. There can be many millions of them.
 */
export function getAllCombinations(
  oscar: Oscar,
  desiredCourses: string[],
  pinnedCrns: string[],
  excludedCrns: string[],
  events: Event[]
): string[][] {
  const crnsList: string[][] = [];
  const dfs = (courseIndex = 0, crns: string[] = []): void => {
    if (courseIndex === desiredCourses.length) {
      crnsList.push(crns);
      return;
    }
    const courseId = desiredCourses[courseIndex];
    if (courseId === undefined) return;
    const course = oscar.findCourse(courseId);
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
        const crnSection = oscar.findSection(crn);
        if (crnSection === undefined) return false;
        if (crnSection.course === section.course) return false;
        return hasConflictBetween(crnSection, section);
      }) ||
      events.some((event) => hasConflictBetweenSectionAndEvent(section, event));
    if (course.hasLab) {
      // These are always set if a course has a lab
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
      // These are always set if a course has no lab
      Object.values(course.sectionGroups ?? {}).forEach((sectionGroup) => {
        if (sectionGroup == null) return;
        const section = sectionGroup.sections.find(isIncluded);
        if (!section || hasConflict(section)) return;
        dfs(courseIndex + 1, [...crns, section.crn]);
      });
    }
  };
  dfs();
  return crnsList;
}

/** Lower is better */
export function getScore(
  oscar: Oscar,
  crns: string[],
  events: Event[],
  ranking: Ranking
): number {
  const starts: Record<string, number> = {};
  const ends: Record<string, number> = {};
  [
    ...crns.flatMap((crn) => oscar.findSection(crn)?.meetings ?? []),
    ...events,
  ].forEach(({ period, days }) => {
    if (period === undefined) return;
    days.forEach((day) => {
      starts[day] = Math.min(starts[day] ?? Infinity, period.start);
      ends[day] = Math.max(ends[day] ?? -Infinity, period.end);
    });
  });
  const sum = (times: Record<string, number>): number =>
    Object.values(times).reduce((total, time) => total + time, 0);
  if (ranking === 'totalSpan') return sum(ends) - sum(starts);
  // This isn't a number if there are no days
  const dayCount = Object.keys(starts).length;
  return ranking === 'averageEnd'
    ? sum(ends) / dayCount
    : -sum(starts) / dayCount;
}
