import type { Section } from '../data/beans';

/**
 * Adds up the credits of all courses that these sections belong to.
 *
 * A lecture and its lab share their credits, so each course counts once.
 * If a section doesn't say how many it has, the crawler gives it the most that
 * the course can have, so the lowest number of a course is the right one.
 */
export default function countCredits(sections: readonly Section[]): number {
  const creditsByCourse = new Map<string, number>();
  sections.forEach(({ course, credits }) => {
    const other = creditsByCourse.get(course.id) ?? Infinity;
    creditsByCourse.set(course.id, Math.min(credits, other));
  });
  return Array.from(creditsByCourse.values()).reduce(
    (total, credits) => total + credits,
    0
  );
}
