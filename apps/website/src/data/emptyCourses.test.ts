import { getAllCombinations } from '../utils/testCombinations';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../utils/testOscar';

// Course Explorer lists some courses without any sections

it('suggests schedules for the other courses', () => {
  const oscar = makeOscar({
    'CS 225': makeCourse('Data Structures', {
      A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
    }),
    'JS 399': makeCourse('Thesis', {}),
  });
  const courses = ['JS 399', 'CS 225'];
  const { crnsList } = oscar.getBestCombinations(courses, [], [], [], 0, 10);
  expect(crnsList).toEqual([['10001']]);
  // The simple version that other tests compare it to
  expect(getAllCombinations(oscar, courses, [], [], [])).toEqual([['10001']]);
});
