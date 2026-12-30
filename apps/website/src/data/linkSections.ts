import type { Section } from './beans';

/**
 * Finds out which sections of a course have to be taken together.
 *
 * Course Explorer only says this in its notes, like "Students must register
 * for one discussion and one lecture section beginning with the same letter".
 * So lecture AL1 goes with discussion ADA or ADB, and BL1 with BDA.
 */

type Part = 'lab' | 'discussion' | 'both';

// These are listed as discussions, but they are complete classes for programs
// in Chicago (City Scholars and the Master of Computer Science)
const CHICAGO_IDS = /^(CSP|MC[S34])$/;

/** What a section is that can't be taken without a lecture, or else `null` */
function getPart({ id, scheduleType }: Section): Part | null {
  if (scheduleType.includes('Lecture') || CHICAGO_IDS.test(id)) return null;
  const isLab = /Lab|Studio/.test(scheduleType);
  const isDiscussion = /Discussion|Recitation|Quiz/.test(scheduleType);
  if (isLab && isDiscussion) return 'both';
  if (isLab) return 'lab';
  return isDiscussion ? 'discussion' : null;
}

/** Whether a section is only a lecture, unlike a "Lecture-Discussion" */
function isOnlyLecture({ scheduleType }: Section): boolean {
  return /Lecture(?![- ]Discussion)/.test(scheduleType);
}

/** Sections with the same letter belong together */
function getLetter({ id }: Section): string | null {
  return /^[A-Z]/.exec(id)?.[0] ?? null;
}

export type LinkedSections = {
  /** Sections that need a section from each of their `labGroups` */
  lectures: Section[];
  /** The labs, discussions and quizzes that go with them */
  labs: Section[];
  /** Sections that can be taken alone */
  others: Section[];
};

/** Links the sections of one class */
function linkClass(sections: Section[]): LinkedSections {
  const labs = sections.filter((section) => getPart(section) !== null);
  const onlyLectures = sections.filter(isOnlyLecture);

  // Some courses have a "Lecture-Discussion" or an online section that still
  // needs a lab or a discussion, like AE1 with AB1, CL1 with CQ, or A with AB1
  const lectureLetters = new Set(onlyLectures.map(getLetter));
  const isLectureToo = (section: Section): boolean => {
    const letter = getLetter(section);
    if (
      letter === null ||
      lectureLetters.has(letter) ||
      !/^Online$|Lecture[- ]Discussion/.test(section.scheduleType)
    ) {
      return false;
    }
    if (section.id === letter) {
      return labs.some(({ id }) => id[0] === letter && /^.[A-Z]\d/.test(id));
    }
    return (
      /^.[ELS]/.test(section.id) &&
      labs.some(({ id }) => id[0] === letter && /^.[BDQY]/.test(id))
    );
  };

  const lectures = sections.filter(
    (section) => isOnlyLecture(section) || isLectureToo(section)
  );
  if (lectures.length === 0 || labs.length === 0) {
    return { lectures: [], labs: [], others: sections };
  }

  const letters = new Set(lectures.map(getLetter));
  const getOwnLabs = (lecture: Section): Section[] => {
    const letter = getLetter(lecture);
    return labs.filter((lab) => letter !== null && getLetter(lab) === letter);
  };
  // Some labs have the letter of no lecture. They go with the lectures that
  // have no labs of their own (in PHYS 211, lectures start with A, discussions
  // with D), or else they are another choice (like an online discussion).
  const otherLabs = labs.filter((lab) => !letters.has(getLetter(lab)));
  const isAnyWithoutLabs = lectures.some(
    (lecture) => getOwnLabs(lecture).length === 0
  );
  lectures.forEach((lecture) => {
    const ownLabs = getOwnLabs(lecture);
    if (ownLabs.length === 0) {
      lecture.labGroups = groupByPart(otherLabs);
      return;
    }
    const ownParts = new Set(ownLabs.map(getPart));
    const alternatives = isAnyWithoutLabs
      ? []
      : otherLabs.filter(
          (lab) => ownParts.size === 1 || ownParts.has(getPart(lab))
        );
    lecture.labGroups = groupByPart(
      labs.filter((lab) => ownLabs.includes(lab) || alternatives.includes(lab))
    );
  });

  return {
    lectures,
    labs,
    others: sections.filter(
      (section) => !lectures.includes(section) && !labs.includes(section)
    ),
  };
}

export default function linkSections(sections: Section[]): LinkedSections {
  // The topics of a course like CS 498 have their own titles. They're different
  // classes, so a lab of one topic doesn't go with a lecture of another.
  const titles = new Set(sections.flatMap(({ title }) => title ?? []));
  if (titles.size < 2) return linkClass(sections);

  const topics = [...Array.from(titles), undefined].map((topic) =>
    linkClass(sections.filter(({ title }) => title === topic))
  );
  const inOrder = (part: keyof LinkedSections): Section[] => {
    const found = new Set(topics.flatMap((topic) => topic[part]));
    return sections.filter((section) => found.has(section));
  };
  return {
    lectures: inOrder('lectures'),
    labs: inOrder('labs'),
    others: inOrder('others'),
  };
}

/**
 * Some courses need both a lab and a discussion.
 * If there are sections that are both, any one of the sections is enough.
 */
function groupByPart(labs: Section[]): Section[][] {
  const onlyLabs = labs.filter((lab) => getPart(lab) === 'lab');
  const discussions = labs.filter((lab) => getPart(lab) === 'discussion');
  return onlyLabs.length + discussions.length === labs.length
    ? [discussions, onlyLabs].filter((group) => group.length > 0)
    : [labs];
}
