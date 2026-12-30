import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  SCHEDULE_TYPES,
  TBA,
} from '../utils/testOscar';

/** Everything that the site suggests for a course, like "AL1 ADA" */
function getSuggestions(
  sectionTypes: Record<string, string>,
  selected: string[] = [],
  excluded: string[] = [],
  titles: Record<string, string> = {}
): string[] {
  // The section IDs are also the CRNs here
  const sections = Object.fromEntries(
    Object.entries(sectionTypes).map(([id, type]) => {
      const typeIndex = SCHEDULE_TYPES.indexOf(type);
      expect(typeIndex).toBeGreaterThan(-1);
      const section = makeSection(id, [makeMeeting(TBA, 'M')], typeIndex);
      section[7] = titles[id];
      return [id, section];
    })
  );
  const { crnsList } = makeOscar({
    'TEST 101': makeCourse('Test', sections),
  }).getBestCombinations(['TEST 101'], selected, excluded, [], 0, 100);
  return crnsList.map((crns) => [...selected, ...crns].join(' '));
}

const LECTURES = { AL1: 'Lecture', BL1: 'Lecture' };
const DISCUSSIONS = {
  ADA: 'Discussion/Recitation',
  ADB: 'Discussion/Recitation',
  BDA: 'Discussion/Recitation',
};

describe('linkSections', () => {
  it('pairs sections beginning with the same letter', () => {
    // Like CS 128 and MATH 231
    expect(getSuggestions({ ...LECTURES, ...DISCUSSIONS })).toEqual([
      'AL1 ADA',
      'AL1 ADB',
      'BL1 BDA',
    ]);
  });

  it('never suggests a quiz without its lecture', () => {
    // CHEM 102
    expect(getSuggestions({ ...LECTURES, AQA: 'Quiz', BQA: 'Quiz' })).toEqual([
      'AL1 AQA',
      'BL1 BQA',
    ]);
  });

  it('asks for a lab and a discussion if there are both', () => {
    // PHYS 211, where no letters match
    const PHYSICS = {
      A1: 'Lecture',
      A2: 'Lecture',
      D2A: 'Discussion/Recitation',
      L2A: 'Laboratory',
      L2B: 'Laboratory',
    };
    expect(getSuggestions(PHYSICS)).toEqual([
      'A1 D2A L2A',
      'A1 D2A L2B',
      'A2 D2A L2A',
      'A2 D2A L2B',
    ]);
  });

  it('takes an online discussion instead of a normal one, not as well', () => {
    // ECON 103
    expect(
      getSuggestions({
        AL1: 'Lecture',
        AD1: 'Discussion/Recitation',
        OD1: 'Online Discussion',
      })
    ).toEqual(['AL1 AD1', 'AL1 OD1']);
  });

  it('gives labs that no lecture has claimed to the lectures without any', () => {
    // FIN 221
    expect(
      getSuggestions({
        AL1: 'Lecture',
        RL4: 'Lecture',
        D02: 'Discussion/Recitation',
        R01: 'Discussion/Recitation',
      })
    ).toEqual(['AL1 D02', 'RL4 R01']);
  });

  it.each([
    // TAM 211, CHEM 232 and PHIL 103
    [{ AE1: 'Lecture-Discussion', AD1: 'Discussion/Recitation' }, 'AE1 AD1'],
    [{ CL1: 'Online', CQ: 'Online Discussion' }, 'CL1 CQ'],
    [{ D: 'Lecture-Discussion', DA1: 'Discussion/Recitation' }, 'D DA1'],
    // Both spellings are used
    [{ AE1: 'Online Lecture Discussion', AB1: 'Laboratory' }, 'AE1 AB1'],
  ])('also pairs sections that are not called a lecture: %j', (types, pair) => {
    expect(getSuggestions(types)).toEqual([pair]);
  });

  it('suggests complete sections alone', () => {
    const types = {
      AL1: 'Lecture',
      ADA: 'Laboratory-Discussion',
      // An online lecture without a lab (CS 307)
      ONL: 'Online Lecture',
      // A class for City Scholars in Chicago (CS 341), which
      // is only suggested if the others are excluded
      CSP: 'Discussion/Recitation',
    };
    expect(getSuggestions(types)).toEqual(['AL1 ADA', 'ONL']);
    expect(getSuggestions(types, [], ['AL1', 'ADA', 'ONL'])).toEqual(['CSP']);
  });

  it('leaves unrelated sections of a topics course alone', () => {
    // LAW 794
    const types = {
      DG: 'Lecture-Discussion',
      D: 'Discussion/Recitation',
      KAP: 'Independent Study',
    };
    // They have the same (unknown) time, so one stands for all
    expect(getSuggestions(types)).toEqual(['DG']);
    expect(
      getSuggestions({ A: 'Online Lecture Discussion', B2: 'Laboratory' })
    ).toEqual(['A']);
  });

  it("doesn't pair the topics of a course with each other", () => {
    // Like CS 199 and PSYC 496, where each topic can be taken alone
    const types = {
      ST1: 'Lecture',
      SL1: 'Laboratory',
      AL1: 'Lecture',
      ADA: 'Discussion/Recitation',
      ADB: 'Discussion/Recitation',
    };
    const [stars, assistants, java] = ['CS Stars', 'Assistants', 'Java'];
    expect(getSuggestions(types)).toEqual(['ST1 SL1', 'AL1 ADA', 'AL1 ADB']);
    expect(
      getSuggestions(types, [], [], {
        ST1: stars,
        SL1: assistants,
        AL1: java,
        ADA: java,
        ADB: java,
      })
    ).toEqual(['AL1 ADA', 'AL1 ADB', 'ST1', 'SL1']);
  });

  it('pairs sections if only some of them have the title', () => {
    const types = { AL1: 'Lecture', ADA: 'Discussion/Recitation' };
    expect(getSuggestions(types, [], [], { AL1: 'Java' })).toEqual(['AL1 ADA']);
  });

  describe('with selected sections', () => {
    const COURSE = { ...LECTURES, ...DISCUSSIONS };

    it('finds the lecture for a selected discussion', () => {
      expect(getSuggestions(COURSE, ['BDA'])).toEqual(['BDA BL1']);
    });

    it('adds nothing to a pair that was selected before', () => {
      // The site used to suggest lectures with any discussion
      expect(getSuggestions(COURSE, ['AL1', 'BDA'])).toEqual(['AL1 BDA']);
      // Even if the lecture's own discussions are excluded
      expect(getSuggestions(COURSE, ['AL1', 'BDA'], ['ADA', 'ADB'])).toEqual([
        'AL1 BDA',
      ]);
    });

    it('has no suggestion if every discussion of a lecture is excluded', () => {
      expect(getSuggestions(COURSE, ['BL1'], ['BDA'])).toEqual([]);
    });
  });
});
