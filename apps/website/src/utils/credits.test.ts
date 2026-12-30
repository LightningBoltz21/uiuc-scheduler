import countCredits from './credits';
import { makeCourse, makeOscar, makeSection } from './testOscar';

const makeSectionWithCredits = (
  crn: string,
  credits: number,
  title?: string
): ReturnType<typeof makeSection> => {
  const section = makeSection(crn, []);
  section[2] = credits;
  section[7] = title;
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

it('counts two topics of the same course separately', () => {
  const oscar = makeOscar({
    'CS 498': makeCourse('Special Topics', {
      ALL: makeSectionWithCredits('10001', 3, 'Applied Large Language Models'),
      AB3: makeSectionWithCredits('10002', 3, 'Algorithms for Big Data'),
      // The labs of the first one. Only one of them says what it belongs to.
      AY1: makeSectionWithCredits('10003', 4, 'Applied Large Language Models'),
      AY2: makeSectionWithCredits('10004', 4),
    }),
  });
  const count = (...crns: string[]): number =>
    countCredits(crns.flatMap((crn) => oscar.findSection(crn) ?? []));

  expect(count('10001', '10002')).toBe(6);
  expect(count('10001', '10003')).toBe(3);
  expect(count('10001', '10004')).toBe(3);
  expect(count('10004', '10001', '10002')).toBe(6);
});
