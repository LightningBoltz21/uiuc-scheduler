import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../utils/testOscar';

/**
 * Everything that the site suggests, like "CS 421 B3".
 * @param courses - Where each section meets, by course
 */
function getSuggestions(
  courses: Record<string, Record<string, string>>,
  selected: string[] = [],
  excluded: string[] = []
): string[] {
  const oscar = makeOscar(
    Object.fromEntries(
      Object.entries(courses).map(([courseId, places], i) => {
        const sections = Object.entries(places).map(([id, place], j) => {
          // All at different times, so that everything fits together
          const meeting = makeMeeting(NINE_AM + i, 'MTWRF'[j] as string);
          meeting[2] = place;
          return [id, makeSection(`${courseId} ${id}`, [meeting])] as const;
        });
        return [courseId, makeCourse('Test', Object.fromEntries(sections))];
      })
    )
  );
  return oscar
    .getBestCombinations(Object.keys(courses), selected, excluded, [], 0, 100)
    .crnsList.map((crns) => crns.join(', '))
    .sort();
}

const CS_421 = {
  B3: '1310 Digital Computer Laboratory',
  CSP: '406 200 S Wacker',
  MC3: 'TBA',
  DS3: 'ONLINE',
};
const CS_521 = {
  LCC: '707 200 S Wacker',
  RL: '0216 Siebel Center for Comp Sci',
};

describe('findProgramSections', () => {
  it("doesn't suggest sections of the Chicago and online programs", () => {
    expect(getSuggestions({ 'CS 421': CS_421 })).toEqual(['CS 421 B3']);
  });

  it.each(['707 200 S Wacker', 'Illini Center', 'ARR Illini Center'])(
    "doesn't suggest a section in Chicago (%s)",
    (place) => {
      expect(getSuggestions({ 'CS 521': { ...CS_521, LCC: place } })).toEqual([
        'CS 521 RL',
      ]);
    }
  );

  it('suggests a section in the Fighting Illini Center in Champaign', () => {
    const place = 'AUD Fighting Illini Center for Exc';
    expect(getSuggestions({ 'RST 118': { A: place, B: 'TBA' } })).toEqual([
      'RST 118 A',
      'RST 118 B',
    ]);
  });

  it('suggests them if a course has no others', () => {
    expect(getSuggestions({ 'TE 440': { A: '406 200 S Wacker' } })).toEqual([
      'TE 440 A',
    ]);
    // The other ones were excluded
    expect(getSuggestions({ 'CS 521': CS_521 }, [], ['CS 521 RL'])).toEqual([
      'CS 521 LCC',
    ]);
  });

  it('suggests them to students who selected one', () => {
    const courses = { 'CS 421': CS_421, 'CS 521': CS_521 };
    expect(getSuggestions(courses, ['CS 421 CSP'])).toEqual([
      'CS 521 LCC',
      'CS 521 RL',
    ]);
    expect(getSuggestions(courses, ['CS 421 B3'])).toEqual(['CS 521 RL']);
  });
});
