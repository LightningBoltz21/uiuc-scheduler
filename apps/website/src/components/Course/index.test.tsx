import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../../utils/testOscar';
import { Course as CourseBean } from '../../data/beans';
import Course from '.';

const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', {
    AL1: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
    AL2: makeSection('10002', [makeMeeting(NINE_AM, 'TR')]),
  }),
});

const getNames = (): (string | null)[] =>
  [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')].map(
    (element) => element.getAttribute('aria-label')
  );

describe('Course', () => {
  it('has a name for each button, since they are only icons', async () => {
    jest.spyOn(CourseBean.prototype, 'fetchGpa').mockResolvedValue({});
    const value = [
      {
        term: '202702',
        oscar,
        desiredCourses: ['CS 225'],
        pinnedCrns: ['10001'],
        excludedCrns: [],
        colorMap: {},
      },
      {},
    ] as unknown as ScheduleContextValue;
    const { container } = render(
      <ScheduleContext.Provider value={value}>
        <Course courseId="CS 225" />
      </ScheduleContext.Provider>
    );
    await act(() => Promise.resolve());

    const courseButtons = ['Edit Color', 'Remove Course'];
    expect(getNames()).toEqual(['Show Sections', ...courseButtons]);

    fireEvent.click(screen.getByLabelText('Show Sections'));
    const exclude = 'Exclude from Combinations';
    expect(getNames()).toEqual([
      'Hide Sections',
      ...courseButtons,
      // The instructor
      'Hide Sections',
      exclude,
      'Unselect AL1',
      exclude,
      'Select AL2',
      exclude,
      'View Instructor Ratings',
      'Open AL1 in Course Explorer',
      'Open AL2 in Course Explorer',
    ]);

    // Chrome stops at an icon too if a tooltip listens for its focus
    expect(container.querySelector('svg[id]')).toBeNull();
  });
});
