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
  return /Lecture(?!-Discussion)/.test(scheduleType);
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

export default function linkSections(sections: Section[]): LinkedSections {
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
      !/^Online$|Lecture-Discussion/.test(section.scheduleType)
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

  // Labs without a lecture of their own letter go with any lecture
  // (in PHYS 211, the lectures start with A and the discussions with D)
  const letters = new Set(lectures.map(getLetter));
  const sharedLabs = labs.filter((lab) => !letters.has(getLetter(lab)));
  lectures.forEach((lecture) => {
    const letter = getLetter(lecture);
    const ownLabs = labs.filter(
      (lab) => letter !== null && getLetter(lab) === letter
    );
    const ownParts = new Set(ownLabs.map(getPart));
    const candidates = labs.filter(
      (lab) =>
        ownLabs.includes(lab) ||
        (sharedLabs.includes(lab) &&
          (ownParts.size < 2 || ownParts.has(getPart(lab))))
    );
    lecture.labGroups = groupByPart(candidates);
  });

  return {
    lectures,
    labs,
    others: sections.filter(
      (section) => !lectures.includes(section) && !labs.includes(section)
    ),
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
