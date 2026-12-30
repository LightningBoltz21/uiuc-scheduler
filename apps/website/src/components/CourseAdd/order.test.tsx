import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { makeCourse, makeOscar } from '../../utils/testOscar';
import CourseAdd from '.';

describe('CourseAdd', () => {
  it('lists the courses of a subject by number', () => {
    // Course Explorer's own order
    const ids = ['CS 101', 'CS 105', 'CS 102', 'CS 124', 'CS 128', 'CS 107'];
    const oscar = makeOscar(
      Object.fromEntries(ids.map((id) => [id, makeCourse(`About ${id}`, {})]))
    );
    render(
      <ScheduleContext.Provider
        value={
          [
            {
              oscar,
              desiredCourses: ['CS 105'],
              pinnedCrns: [],
              excludedCrns: [],
              colorMap: {},
            },
            { patchSchedule: jest.fn() },
          ] as unknown as ScheduleContextValue
        }
      >
        <CourseAdd />
      </ScheduleContext.Provider>
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'cs' } });

    const titles = screen.getAllByText(/About/).map((e) => e.textContent);
    expect(titles).toEqual([
      'About CS 101',
      'About CS 102',
      'About CS 107',
      'About CS 124',
      'About CS 128',
    ]);
  });
});
