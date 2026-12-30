import type { Section } from '../data/beans';

/**
 * Adds up the credits of all classes that these sections belong to.
 *
 * A lecture and its lab share their credits, so each course counts once.
 * Only topics courses, like CS 498, have several classes: their sections have
 * titles, and each title counts once.
 * If a section doesn't say how many it has, the crawler gives it the most that
 * the course can have, so the lowest number of a class is the right one.
 */
export default function countCredits(sections: readonly Section[]): number {
  const creditsByClass = new Map<string, number>();
  sections.forEach(({ course, title, credits }) => {
    // Without a title, it could be a lab of the class that has one
    const topic =
      title ??
      sections.find((other) => other.course.id === course.id && other.title)
        ?.title;
    const key = JSON.stringify([course.id, topic]);
    const other = creditsByClass.get(key) ?? Infinity;
    creditsByClass.set(key, Math.min(credits, other));
  });
  return Array.from(creditsByClass.values()).reduce(
    (total, credits) => total + credits,
    0
  );
}
