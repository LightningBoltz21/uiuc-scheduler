import findBestCombinations, { SORTING_OPTIONS } from './bestCombinations';
import Oscar from './beans/Oscar';
import { CrawlerCourse, CrawlerSection, Event } from '../types';
import { getAllCombinations, getScore } from '../utils/testCombinations';

const SCHEDULE_TYPES = ['Lecture', 'Discussion/Recitation', 'Laboratory'];
const LECTURE = 0;
const DISCUSSION = 1;
const LAB = 2;
// Includes a class without a time, which is stored with -1 as its start & end
const PERIODS = [
  '800 - 850',
  '900 - 950',
  '930 - 1050',
  '1000 - 1050',
  '1100 - 1220',
  '1300 - 1350',
  '1400 - 1550',
  '1430 - 1650',
  '1700 - 1950',
  'TBA',
  'ARRANGED',
];
// The whole term, and its two halves
const DATE_RANGES = [
  'Jan 19, 2027 - May 5, 2027',
  'Jan 19, 2027 - Mar 12, 2027',
  'Mar 15, 2027 - May 5, 2027',
];
const DAYS = ['MWF', 'TR', 'M', 'T', 'W', 'R', 'F', 'MW', 'S'];

type Random = (max: number) => number;

/** Random numbers that are the same every time that the tests run */
function makeRandom(seed: number): Random {
  let state = seed;
  return (max) => {
    // `Math.imul`, because the exact product doesn't fit in a normal number.
    // Without it, the same 96 schedules came back over and over.
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * max);
  };
}

function makeOscar(courses: Record<string, CrawlerCourse>): Oscar {
  return new Oscar(
    {
      courses,
      caches: {
        periods: PERIODS,
        dateRanges: DATE_RANGES,
        scheduleTypes: SCHEDULE_TYPES,
        campuses: ['Urbana-Champaign'],
        attributes: [],
        gradeBases: ['Letter Graded'],
        locations: [],
        finalDates: [],
        finalTimes: [],
        fullCourseNames: {},
      },
      updatedAt: '2027-01-01T00:00:00.000Z',
      version: 3,
    },
    '202702'
  );
}

function makeRandomOscar(
  random: Random,
  courseCount: number,
  maxSections: number,
  hasHalfTerms = false,
  days = DAYS
): Oscar {
  const courses: Record<string, CrawlerCourse> = {};
  let sectionCount = 0;
  for (let i = 0; i < courseCount; i++) {
    const sections: Record<string, CrawlerSection> = {};
    // eslint-disable-next-line no-loop-func
    const addSections = (scheduleType: number, prefix: string): void => {
      const count = 1 + random(maxSections);
      for (let j = 0; j < count; j++) {
        const dateRange = hasHalfTerms ? random(DATE_RANGES.length) : 0;
        const meetings = Array.from(
          { length: random(4) === 0 ? 2 : 1 },
          (): CrawlerSection[1][number] => [
            random(PERIODS.length),
            days[random(days.length)] as string,
            'Somewhere 101',
            -1,
            [],
            dateRange,
            -1,
            -1,
          ]
        );
        sectionCount += 1;
        const crn = String(10000 + sectionCount);
        sections[`${prefix}${j}`] = [crn, meetings, 3, scheduleType, 0, [], 0];
      }
    };
    // Sections with the same letter belong together
    addSections(LECTURE, random(2) ? 'A' : 'L');
    if (random(2)) addSections(LECTURE, 'BL');
    if (random(3) > 0) addSections(DISCUSSION, 'AD');
    if (random(3) === 0) addSections(DISCUSSION, 'BD');
    if (random(3) === 0) addSections(LAB, random(2) ? 'AB' : 'C');
    courses[`TEST ${i}`] = [`Test ${i}`, sections, undefined, null];
  }
  return makeOscar(courses);
}

const WORK: Event = {
  id: 'work',
  name: 'Work',
  period: { start: 12 * 60, end: 13 * 60 },
  days: ['M', 'W'],
};

type RandomCourses = {
  name: string;
  seed: number;
  count: number;
  makeNext: (random: Random, i: number) => Oscar;
};
const RANDOM_COURSES: RandomCourses[] = [
  {
    name: 'courses of all sizes',
    seed: 1,
    count: 300,
    makeNext: (random, i) =>
      makeRandomOscar(random, 1 + random(4), 5, i % 2 === 1),
  },
  {
    // Many of these are at the same time, in different halves of the term
    name: 'small courses on the same day',
    seed: 13,
    count: 4000,
    makeNext: (random) => makeRandomOscar(random, 3, 2, true, ['M', 'MW']),
  },
];

/** Compares the search to sorting every combination of random courses */
function checkSearch({ seed, count, makeNext }: RandomCourses): void {
  const random = makeRandom(seed);
  let checkedCount = 0;
  let truncatedCount = 0;
  for (let i = 0; i < count; i++) {
    const oscar = makeNext(random, i);
    const desiredCourses = oscar.courses.map(({ id }) => id);
    const crns = Object.keys(oscar.crnMap);
    const pickCrns = (length: number): string[] =>
      Array.from({ length }, () => crns[random(crns.length)] ?? '');
    // Selected sections can overlap, so sometimes select every first lecture
    const lectureCrns = oscar.courses.map(
      ({ sections }) => sections[0]?.crn ?? ''
    );
    const pinnedCrns = Array.from(
      new Set(random(4) === 0 ? lectureCrns : pickCrns(random(3)))
    );
    const excludedCrns = pickCrns(random(4)).filter(
      (crn) => !pinnedCrns.includes(crn)
    );
    const events = random(3) === 0 ? [WORK] : [];
    const limit = [1, 7, 100][random(3)] as number;

    const all = getAllCombinations(
      oscar,
      desiredCourses,
      pinnedCrns,
      excludedCrns,
      events
    );
    // A few have tens of thousands, which would take longer than all others
    // eslint-disable-next-line no-continue
    if (all.length > 2000) continue;
    checkedCount += 1;
    if (all.length > limit) truncatedCount += 1;
    SORTING_OPTIONS.forEach(({ ranking }, sortingOptionIndex) => {
      const scored = all.map((combination) => ({
        combination,
        score: getScore(
          oscar,
          [...pinnedCrns, ...combination],
          events,
          ranking
        ),
      }));
      // Averages aren't defined for combinations without any days,
      // so there is no right order to compare to
      if (scored.some(({ score }) => Number.isNaN(score))) return;
      const sorted = scored
        .sort((a, b) => a.score - b.score)
        .map(({ combination }) => combination);
      expect(
        oscar.getBestCombinations(
          desiredCourses,
          pinnedCrns,
          excludedCrns,
          events,
          sortingOptionIndex,
          limit
        )
      ).toEqual({
        crnsList: sorted.slice(0, limit),
        // If the list is exactly full, there only "may be" more
        hasMore:
          all.length === limit ? expect.any(Boolean) : all.length > limit,
      });
    });
  }
  // Make sure that this covers the interesting cases
  expect(checkedCount).toBeGreaterThan(count * 0.9);
  expect(truncatedCount).toBeGreaterThan(count * 0.1);
}

describe('findBestCombinations', () => {
  it.each(RANDOM_COURSES.map((courses) => [courses.name, courses] as const))(
    'matches sorting every combination of %s',
    (_, courses) => checkSearch(courses)
  );

  it('fills in the rest around selected lectures that overlap', () => {
    // Both courses have a lecture at the same time, and a lab at another time
    const makeCourse = (firstCrn: number, labPeriod: number): CrawlerCourse => {
      const makeSection = (
        crn: number,
        periodIndex: number,
        scheduleType: number
      ): CrawlerSection => [
        String(crn),
        [[periodIndex, 'MWF', 'Somewhere 101', -1, [], 0, -1, -1]],
        3,
        scheduleType,
        0,
        [],
        0,
      ];
      const sections = {
        AL1: makeSection(firstCrn, 0, LECTURE),
        ADA: makeSection(firstCrn + 1, labPeriod, DISCUSSION),
      };
      return ['Test', sections, undefined, null];
    };
    const oscar = makeOscar({
      'TEST 1': makeCourse(10001, 3),
      'TEST 2': makeCourse(20001, 5),
    });
    expect(
      oscar.getBestCombinations(
        ['TEST 1', 'TEST 2'],
        ['10001', '20001'],
        [],
        [],
        0,
        10
      )
    ).toEqual({ crnsList: [['10002', '20002']], hasMore: false });
  });

  describe('with sections of one course at the same time', () => {
    const makeSection = (
      crn: string,
      period: string,
      scheduleType: number
    ): CrawlerSection => [
      crn,
      [[PERIODS.indexOf(period), 'M', '', -1, [], 0, -1, -1]],
      3,
      scheduleType,
      0,
      [],
      0,
    ];
    const getCrns = (
      sections: Record<string, CrawlerSection>,
      pinnedCrns: string[] = []
    ): string[][] =>
      makeOscar({
        'PHYS 211': ['Mechanics', sections, undefined, null],
      }).getBestCombinations(['PHYS 211'], pinnedCrns, [], [], 0, 10).crnsList;

    const LECTURES = {
      A1: makeSection('lecture 9', '900 - 950', LECTURE),
      A2: makeSection('lecture 10', '1000 - 1050', LECTURE),
    };
    const DISCUSSIONS = {
      D1: makeSection('discussion 9', '900 - 950', DISCUSSION),
      D2: makeSection('discussion 11', '1100 - 1220', DISCUSSION),
    };

    it('only suggests a discussion that fits the lecture', () => {
      const crnsList = getCrns({ ...LECTURES, ...DISCUSSIONS });
      expect(crnsList).toHaveLength(3);
      expect(crnsList).toEqual(
        expect.arrayContaining([
          ['lecture 9', 'discussion 11'],
          ['lecture 10', 'discussion 9'],
          ['lecture 10', 'discussion 11'],
        ])
      );
    });

    it('only suggests a lab that fits the discussion', () => {
      const L1 = makeSection('lab 11', '1100 - 1220', LAB);
      const L2 = makeSection('lab 14', '1400 - 1550', LAB);
      expect(getCrns({ A1: LECTURES.A1, D2: DISCUSSIONS.D2, L1, L2 })).toEqual([
        ['lecture 9', 'discussion 11', 'lab 14'],
      ]);
    });

    it('only suggests sections that fit the selected one', () => {
      const sections = { ...LECTURES, ...DISCUSSIONS };
      expect(getCrns(sections, ['discussion 9'])).toEqual([['lecture 10']]);
      expect(getCrns(sections, ['lecture 9'])).toEqual([['discussion 11']]);
    });

    it('keeps the lecture if a selected section is always held during it', () => {
      // Like ECE 484 ONL, an online section that isn't the only choice
      const sections = { A1: LECTURES.A1, ...DISCUSSIONS };
      expect(getCrns(sections)).toEqual([['lecture 9', 'discussion 11']]);
      expect(getCrns(sections, ['discussion 9'])).toEqual([['lecture 9']]);
    });

    it('keeps selected sections that overlap', () => {
      expect(
        getCrns({ ...LECTURES, ...DISCUSSIONS }, ['lecture 9', 'discussion 9'])
      ).toEqual([[]]);
    });

    it('suggests a lecture and its discussion if they always overlap', () => {
      // Like CS 233, where the discussion is an online version of the lecture
      expect(getCrns({ A1: LECTURES.A1, D1: DISCUSSIONS.D1 })).toEqual([
        ['lecture 9', 'discussion 9'],
      ]);
    });
  });

  it('lets classes in different halves of the term be at the same time', () => {
    const makeHalfTermCourse = (crn: string, dates: number): CrawlerCourse => [
      'Test',
      {
        A: [
          crn,
          [[0, 'MWF', 'Somewhere 101', -1, [], dates, -1, -1]],
          3,
          LECTURE,
          0,
          [],
          0,
        ],
      },
      undefined,
      null,
    ];
    const oscar = makeOscar({
      'TEST 0': makeHalfTermCourse('10001', 0),
      'TEST 1': makeHalfTermCourse('10002', 1),
      'TEST 2': makeHalfTermCourse('10003', 2),
    });
    const getCrns = (...courses: string[]): string[][] =>
      oscar.getBestCombinations(courses, [], [], [], 0, 10).crnsList;
    expect(getCrns('TEST 1', 'TEST 2')).toEqual([['10002', '10003']]);
    // This one is in the whole term
    expect(getCrns('TEST 0', 'TEST 1')).toEqual([]);
    expect(getCrns('TEST 0', 'TEST 2')).toEqual([]);
  });

  it('ignores the days of classes with an arranged time', () => {
    const meet = (period: string, days: string): CrawlerSection[1][number] => [
      PERIODS.indexOf(period),
      days,
      '',
      -1,
      [],
      0,
      -1,
      -1,
    ];
    const oscar = makeOscar({
      'CHIN 202': [
        'Elementary Chinese II',
        { C: ['1', [meet('ARRANGED', 'M')], 3, LECTURE, 0, [], 0] },
        undefined,
        null,
      ],
      'CS 225': [
        'Data Structures',
        {
          // Starts and ends early, with a long break
          A: [
            '2',
            [meet('800 - 850', 'M'), meet('1100 - 1220', 'M')],
            3,
            LECTURE,
            0,
            [],
            0,
          ],
          B: [
            '3',
            [meet('1300 - 1350', 'M'), meet('1400 - 1550', 'M')],
            3,
            LECTURE,
            0,
            [],
            0,
          ],
        },
        undefined,
        null,
      ],
    });
    const getBest = (ranking: 'totalSpan' | 'averageStart'): unknown =>
      findBestCombinations({
        oscar,
        desiredCourses: ['CHIN 202', 'CS 225'],
        pinnedCrns: [],
        excludedCrns: [],
        events: [],
        ranking,
        limit: 1,
      }).crnsList[0];
    expect(getBest('totalSpan')).toEqual(['1', '3']);
    expect(getBest('averageStart')).toEqual(['1', '3']);
  });

  it('puts combinations without any class times last', () => {
    const oscar = makeRandomOscar(makeRandom(1), 1, 1);
    const { id, sections } = oscar.courses[0] as Oscar['courses'][number];
    sections.forEach((section) => {
      section.meetings = [];
    });
    expect(oscar.getBestCombinations([id], [], [], [], 1, 10)).toEqual({
      crnsList: getAllCombinations(oscar, [id], [], [], []),
      hasMore: false,
    });
  });

  it('handles far more combinations than fit into memory', () => {
    const oscar = makeRandomOscar(makeRandom(5), 8, 40);
    const desiredCourses = oscar.courses.map(({ id }) => id);
    SORTING_OPTIONS.forEach(({ ranking }) => {
      const { crnsList, hasMore } = findBestCombinations({
        oscar,
        desiredCourses,
        pinnedCrns: [],
        excludedCrns: [],
        events: [],
        ranking,
        limit: 1000,
        // Global variables are very slow in Jest, so don't look for as long
        maxWork: 200000,
      });
      expect(crnsList).toHaveLength(1000);
      expect(hasMore).toBe(true);
      expect(new Set(crnsList.map(String)).size).toBe(1000);
    });
  });

  it('still returns valid combinations if it has to stop early', () => {
    const oscar = makeRandomOscar(makeRandom(3), 4, 5);
    const desiredCourses = oscar.courses.map(({ id }) => id);
    const all = getAllCombinations(oscar, desiredCourses, [], [], []);
    const allCrns = new Set(all.map(String));
    expect(all.length).toBeGreaterThan(100);

    const { crnsList, hasMore } = findBestCombinations({
      oscar,
      desiredCourses,
      pinnedCrns: [],
      excludedCrns: [],
      events: [],
      ranking: 'totalSpan',
      limit: 100,
      maxWork: 2000,
    });
    expect(hasMore).toBe(true);
    expect(crnsList.length).toBeGreaterThan(0);
    expect(new Set(crnsList.map(String)).size).toBe(crnsList.length);
    crnsList.forEach((crns) => {
      expect(allCrns.has(String(crns))).toBe(true);
    });
  });

  it('leaves out a course that was cancelled', () => {
    const oscar = makeRandomOscar(makeRandom(1), 2, 3);
    const getCrns = (...courses: string[]): string[][] =>
      oscar.getBestCombinations(courses, [], [], [], 0, 10).crnsList;
    const others = getCrns('TEST 0', 'TEST 1');
    expect(others.length).toBeGreaterThan(0);
    expect(getCrns('TEST 0', 'TEST 99', 'TEST 1')).toEqual(others);
    expect(
      getAllCombinations(oscar, ['TEST 99', 'TEST 0'], [], [], [])
    ).toEqual(getAllCombinations(oscar, ['TEST 0'], [], [], []));
  });
});
