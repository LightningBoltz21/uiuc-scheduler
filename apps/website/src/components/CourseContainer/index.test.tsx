import React, { useContext, useMemo, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import CourseContainer from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { defaultSchedule, Schedule } from '../../data/types';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../../utils/testOscar';

// MATH 531 and section 10002 were cancelled after they were added
const oscar = makeOscar({
  'JS 399': makeCourse('Thesis', {}),
  'CS 225': makeCourse('Data Structures', {
    A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
  }),
});

let schedule: Schedule;

function TestCourseContainer({
  initial,
}: {
  initial: Partial<Schedule>;
}): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [current, setCurrent] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    ...initial,
  });
  schedule = current;
  const value = useMemo<ScheduleContextValue>(
    () => [
      { ...state, ...current, oscar },
      {
        ...setters,
        patchSchedule: (patch): void => setCurrent({ ...current, ...patch }),
      },
    ],
    [state, setters, current]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <CourseContainer />
    </ScheduleContext.Provider>
  );
}

beforeEach(() => {
  // No GPA data
  window.fetch = jest.fn().mockResolvedValue({ status: 404 });
});

const NOTE = 'No longer in Course Explorer';

/** The buttons of the course or section with the note */
const getButtons = (): Element[] =>
  Array.from(
    screen.getByText(NOTE).closest('.Course')?.querySelectorAll('.action') ?? []
  );

describe('CourseContainer', () => {
  it('shows a cancelled course, so that it can be removed', () => {
    render(
      <TestCourseContainer
        initial={{
          desiredCourses: ['CS 225', 'MATH 531'],
          colorMap: { 'CS 225': '#333333', 'MATH 531': '#666666' },
        }}
      />
    );
    screen.getByText('MATH 531');
    // A click anywhere on the row uses the first button
    fireEvent.click(getButtons()[0] as Element);
    expect(schedule.desiredCourses).toEqual(['CS 225', 'MATH 531']);

    fireEvent.click(getButtons()[1] as Element);
    expect(schedule.desiredCourses).toEqual(['CS 225']);
    expect(schedule.colorMap).toEqual({ 'CS 225': '#333333' });
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('says which courses have no sections', () => {
    render(
      <TestCourseContainer initial={{ desiredCourses: ['CS 225', 'JS 399'] }} />
    );
    const notes = screen.getAllByText('No sections this term');
    expect(notes.map((note) => note.closest('.Course')?.textContent)).toEqual([
      expect.stringContaining('JS 399'),
    ]);
  });

  it('says which of the selected sections were cancelled', () => {
    render(
      <TestCourseContainer
        initial={{
          desiredCourses: ['CS 225'],
          pinnedCrns: ['10001', '10002'],
        }}
      />
    );
    screen.getByText('CRN 10002');
    fireEvent.click(getButtons()[1] as Element);

    expect(schedule.pinnedCrns).toEqual(['10001']);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
