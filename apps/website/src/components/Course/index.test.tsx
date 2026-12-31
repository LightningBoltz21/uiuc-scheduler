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

async function renderCourse(): Promise<HTMLElement> {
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
  return container;
}

describe('Course', () => {
  it('has a name for each button, since they are only icons', async () => {
    const container = await renderCourse();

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

  it('wakes the server for open seats when it is opened', async () => {
    const fetch = jest.fn().mockResolvedValue({});
    window.fetch = fetch;
    // The test above may have woken it already
    const start = Date.now() + 60 * 60 * 1000;
    const now = jest.spyOn(Date, 'now').mockReturnValue(start);
    await renderCourse();
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Show Sections'));
    expect(fetch.mock.calls).toEqual([
      [
        'https://uiuc-scheduler-functions.azurewebsites.net/',
        { method: 'HEAD', mode: 'no-cors' },
      ],
    ]);

    // It's still awake after 5 minutes, but may not be after 20
    const reopen = (): void => {
      fireEvent.click(screen.getAllByLabelText('Hide Sections')[0] as Element);
      fireEvent.click(screen.getByLabelText('Show Sections'));
    };
    now.mockReturnValue(start + 5 * 60 * 1000);
    reopen();
    expect(fetch).toHaveBeenCalledTimes(1);
    now.mockReturnValue(start + 20 * 60 * 1000);
    reopen();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
