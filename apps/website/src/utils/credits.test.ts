import countCredits from './credits';
import { makeCourse, makeOscar, makeSection } from './testOscar';

const makeSectionWithCredits = (
  crn: string,
  credits: number
): ReturnType<typeof makeSection> => {
  const section = makeSection(crn, []);
  section[2] = credits;
  return section;
};

it('counts each course once, with the credits of its lecture', () => {
  const oscar = makeOscar({
    // A lecture with 3 credits, and a lab that only says "3 OR 4 hours"
    'ME 452': makeCourse('Manufacturing', {
      AB1: makeSectionWithCredits('10001', 4),
      AL3: makeSectionWithCredits('10002', 3),
    }),
    'CS 225': makeCourse('Data Structures', {
      AL1: makeSectionWithCredits('20001', 4),
    }),
  });
  const getSections = (...crns: string[]): Parameters<typeof countCredits>[0] =>
    crns.flatMap((crn) => oscar.findSection(crn) ?? []);

  expect(countCredits(getSections('10001', '10002'))).toBe(3);
  expect(countCredits(getSections('10002', '10001', '20001'))).toBe(7);
  expect(countCredits([])).toBe(0);
});
