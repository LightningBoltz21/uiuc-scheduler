import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  OverlayCrnsContext,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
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
  'CS 233': makeCourse('Computer Architecture', {
    AL1: makeSection('10002', [makeMeeting(NINE_AM, 'MWF')]),
    BL1: makeSection('10003', [makeMeeting(NINE_AM, 'TR')]),
  }),
});
const patchSchedule = jest.fn();
const setOverlayCrns = jest.fn();

/** Returns the listed combinations */
function renderWith(desiredCourses: string[]): NodeListOf<Element> {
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
    { patchSchedule },
  ] as unknown as ScheduleContextValue;
  const { container } = render(
    <ScheduleContext.Provider value={value}>
      <OverlayCrnsContext.Provider value={[null, setOverlayCrns]}>
        <CombinationContainer />
      </OverlayCrnsContext.Provider>
    </ScheduleContext.Provider>
  );
  return container.querySelectorAll('.combination');
}

const HINT = /Add your courses to see/;

describe('CombinationContainer', () => {
  it('says what to do when there are no courses', () => {
    expect(renderWith([])).toHaveLength(0);
    expect(screen.queryByText(HINT)).not.toBeNull();
  });

  it('lists the combinations of the courses', () => {
    expect(renderWith(['CS 225'])).toHaveLength(1);
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('stops previewing a combination once it is chosen', () => {
    const second = renderWith(['CS 233'])[1] as Element;
    fireEvent.mouseEnter(second);
    expect(setOverlayCrns).toHaveBeenLastCalledWith([expect.any(String)]);
    // The list then has only one combination, so the mouse can't leave this one
    fireEvent.click(second);
    expect(patchSchedule).toHaveBeenCalledTimes(1);
    expect(setOverlayCrns).toHaveBeenLastCalledWith([]);
  });

  it('can be used with the keyboard', () => {
    patchSchedule.mockClear();
    renderWith(['CS 225', 'CS 233']);
    const only = screen.getByRole('button', {
      name: 'Schedule 1, CS 225 AL1, CS 233 BL1',
    });
    only.focus();
    expect(document.activeElement).toBe(only);
    expect(setOverlayCrns).toHaveBeenLastCalledWith(['10001', '10003']);

    fireEvent.keyDown(only, { key: 'Enter' });
    expect(patchSchedule).toHaveBeenLastCalledWith({
      pinnedCrns: ['10001', '10003'],
    });
    expect(setOverlayCrns).toHaveBeenLastCalledWith([]);
  });
});
