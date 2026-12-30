import type { Course, Section } from './beans';

/**
 * Some sections are only for students of a special program, and many of those
 * meet in Chicago. Course Explorer only says so in its notes, but their names
 * are always the same.
 */

// Complete classes for programs in Chicago
// (City Scholars and the Master of Computer Science)
export const CHICAGO_IDS = /^(CSP|MC[S34])$/;

// The online Master of Computer Science
const ONLINE_IDS = /^DS[34O]$/;

// Not the "Fighting Illini Center", which is in Champaign
const CHICAGO_PLACES = /^(\S+ )?(200 S Wacker|Illini Center|Chicago IL)$/;

function isForProgram({ id, meetings }: Section): boolean {
  return (
    CHICAGO_IDS.test(id) ||
    ONLINE_IDS.test(id) ||
    meetings.some(({ where }) => CHICAGO_PLACES.test(where))
  );
}

/**
 * Finds the sections that most students can't take, so that they aren't
 * suggested. They still are if a course has no others, or if one of them is
 * selected, since that means that the student is in such a program.
 */
export default function findProgramSections(
  courses: Course[],
  selectedSections: Section[],
  excludedCrns: readonly string[]
): Section[] {
  if (selectedSections.some(isForProgram)) return [];
  return courses.flatMap(({ sections, onlyLabs = [] }) => {
    const hasOthers = sections.some(
      (section) =>
        !isForProgram(section) &&
        !onlyLabs.includes(section) &&
        !excludedCrns.includes(section.crn)
    );
    return hasOthers ? sections.filter(isForProgram) : [];
  });
}
