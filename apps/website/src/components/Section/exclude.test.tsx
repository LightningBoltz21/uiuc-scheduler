import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../../data/beans/Oscar';
import Section from '.';
import { Section as SectionBean } from '../../data/beans';
import {
  OverlayCrnsContext,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import { makeCourse, makeOscar, makeSection } from '../../utils/testOscar';

// Importing every component would include the map library
jest.mock('..', () => ({
  ActionRow: jest.requireActual<{ default: unknown }>('../ActionRow').default,
  Button: jest.requireActual<{ default: unknown }>('../Button').default,
}));

const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', { AL1: makeSection('10001', []) }),
});

it('stops previewing a section once it is excluded', () => {
  const setOverlayCrns = jest.fn();
  const patchSchedule = jest.fn();
  const value = [
    { term: '202702', pinnedCrns: [], excludedCrns: [] },
    { patchSchedule },
  ] as unknown as ScheduleContextValue;
  render(
    <ScheduleContext.Provider value={value}>
      <OverlayCrnsContext.Provider value={[null, setOverlayCrns]}>
        <Section
          section={oscar.findSection('10001') as SectionBean}
          pinned={false}
          color={undefined}
        />
      </OverlayCrnsContext.Provider>
    </ScheduleContext.Provider>
  );
  const button = screen.getByLabelText('Exclude from Combinations');
  fireEvent.mouseEnter(button.closest('.Section') as Element);
  expect(setOverlayCrns).toHaveBeenLastCalledWith(['10001']);
  // The section leaves the list, so the mouse can't leave the section
  fireEvent.click(button);
  expect(patchSchedule).toHaveBeenCalledTimes(1);
  expect(setOverlayCrns).toHaveBeenLastCalledWith([]);
});
