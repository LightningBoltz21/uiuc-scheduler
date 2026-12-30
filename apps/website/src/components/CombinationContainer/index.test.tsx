import React from 'react';
import { render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../../utils/testOscar';
import CombinationContainer from '.';

const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', {
    AL1: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
  }),
});

/** Returns how many combinations are listed */
function renderWith(desiredCourses: string[]): number {
  // The list is only as long as its container, which has no size in tests
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(500);
  jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(250);
  const value = [
    {
      oscar,
      desiredCourses,
      pinnedCrns: [],
      excludedCrns: [],
      events: [],
      colorMap: {},
      sortingOptionIndex: 0,
    },
    {},
  ] as unknown as ScheduleContextValue;
  const { container } = render(
    <ScheduleContext.Provider value={value}>
      <CombinationContainer />
    </ScheduleContext.Provider>
  );
  return container.querySelectorAll('.combination').length;
}

const HINT = /Add your courses to see/;

describe('CombinationContainer', () => {
  it('says what to do when there are no courses', () => {
    expect(renderWith([])).toBe(0);
    expect(screen.queryByText(HINT)).not.toBeNull();
  });

  it('lists the combinations of the courses', () => {
    expect(renderWith(['CS 225'])).toBe(1);
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
