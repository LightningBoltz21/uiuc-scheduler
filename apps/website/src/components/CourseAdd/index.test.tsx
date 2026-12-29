import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Oscar from '../../data/beans/Oscar';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import CourseAdd from '.';

const oscar = new Oscar(
  {
    courses: { 'CS 225': ['Data Structures', {}, undefined, null] },
    caches: {
      periods: [],
      dateRanges: [],
      scheduleTypes: [],
      campuses: [],
      attributes: [],
      gradeBases: [],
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

describe('CourseAdd', () => {
  it('keeps the sections that were excluded from other courses', () => {
    const patchSchedule = jest.fn();
    const value = [
      {
        oscar,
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

    const input = screen.getByPlaceholderText('XX 0000');
    fireEvent.change(input, { target: { value: 'cs 225' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(patchSchedule).toHaveBeenCalledTimes(1);
    expect(patchSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ desiredCourses: ['MATH 241', 'CS 225'] })
    );
    expect(patchSchedule).not.toHaveBeenCalledWith(
      expect.objectContaining({ excludedCrns: expect.anything() as unknown })
    );
  });
});
