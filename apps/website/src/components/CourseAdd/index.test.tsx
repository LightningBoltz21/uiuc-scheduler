import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { makeCourse, makeOscar } from '../../utils/testOscar';
import CourseAdd from '.';

const courses = {
  'CS 225': makeCourse('Data Structures', {}),
  'MATH 241': makeCourse('Calculus III', {}),
};

/** Renders the search with MATH 241 in the schedule, and types into it */
function search(text: string, isPartial = false): jest.Mock {
  const patchSchedule = jest.fn();
  const value = [
    {
      oscar: makeOscar(courses, '202702', isPartial),
      desiredCourses: ['MATH 241'],
      pinnedCrns: [],
      excludedCrns: ['10001'],
      colorMap: {},
    },
    { patchSchedule },
  ] as unknown as ScheduleContextValue;
  render(
    <ScheduleContext.Provider value={value}>
      <CourseAdd />
    </ScheduleContext.Provider>
  );
  const input = screen.getByPlaceholderText('Add a course, like CS 225');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
  return patchSchedule;
}

describe('CourseAdd', () => {
  it('keeps the sections that were excluded from other courses', () => {
    const patchSchedule = search('cs 225');

    expect(patchSchedule).toHaveBeenCalledTimes(1);
    expect(patchSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ desiredCourses: ['MATH 241', 'CS 225'] })
    );
    expect(patchSchedule).not.toHaveBeenCalledWith(
      expect.objectContaining({ excludedCrns: expect.anything() as unknown })
    );
  });

  const HINT = 'Type a subject and a number, like CS 225.';
  it.each([
    ['data structures', `No courses found this term. ${HINT}`],
    ['cs 999', `No courses found this term. ${HINT}`],
    // Not wrong yet, this could become MATH
    ['mat', HINT],
    ['math241', 'Already in your schedule: MATH 241'],
  ])('explains why there are no courses for "%s"', (text, message) => {
    expect(search(text)).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(message);
  });

  it('says that courses are still loading', () => {
    search('math 257', true);
    expect(screen.getByRole('status').textContent).toBe(
      'Loading the list of courses...'
    );
  });
});
