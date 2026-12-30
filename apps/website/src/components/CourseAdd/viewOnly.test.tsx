import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  IsViewOnlyContext,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import { makeCourse, makeOscar } from '../../utils/testOscar';
import CourseAdd from '.';

describe('CourseAdd while connecting to the account', () => {
  it('keeps the text until the course can be added', () => {
    const patchSchedule = jest.fn();
    const value = [
      {
        oscar: makeOscar({ 'CS 225': makeCourse('Data Structures', {}) }),
        desiredCourses: [],
        pinnedCrns: [],
        excludedCrns: [],
        colorMap: {},
      },
      { patchSchedule },
    ] as unknown as ScheduleContextValue;
    const page = (isViewOnly: boolean): React.ReactElement => (
      <IsViewOnlyContext.Provider value={isViewOnly}>
        <ScheduleContext.Provider value={value}>
          <CourseAdd />
        </ScheduleContext.Provider>
      </IsViewOnlyContext.Provider>
    );
    const { rerender } = render(page(true));
    const input = screen.getByRole<HTMLInputElement>('textbox');
    fireEvent.change(input, { target: { value: 'cs 225' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(patchSchedule).not.toHaveBeenCalled();
    expect(input.value).toBe('cs 225');

    rerender(page(false));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(patchSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ desiredCourses: ['CS 225'] })
    );
    expect(input.value).toBe('');
  });
});
