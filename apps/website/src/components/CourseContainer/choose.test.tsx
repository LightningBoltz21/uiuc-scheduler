import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import copy from 'copy-to-clipboard';

import Header from '../Header';
import { CombinationContainer, CourseContainer } from '..';
import {
  OverlayCrnsContext,
  OverlayCrnsContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import { Course } from '../../data/beans';
import { defaultSchedule, Schedule } from '../../data/types';
import { CrawlerSection } from '../../types';
import {
  DISCUSSION,
  ELEVEN_AM,
  LECTURE,
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TEN_AM,
} from '../../utils/testOscar';

// Clicks through choosing sections, up to the CRNs to register with

jest.mock('copy-to-clipboard', () => ({
  __esModule: true,
  default: jest.fn(),
}));
// The desktop layout
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const taughtBy = (
  instructor: string,
  crn: string,
  time: number,
  type = LECTURE
): CrawlerSection => {
  const meeting = makeMeeting(time, 'MW');
  meeting[4] = [instructor];
  return makeSection(crn, [meeting], type);
};
const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', {
    AL1: taughtBy('Doe, J', '10001', NINE_AM),
    ADA: taughtBy('Roe, K', '10002', TEN_AM, DISCUSSION),
    ADB: taughtBy('Roe, K', '10003', ELEVEN_AM, DISCUSSION),
  }),
  'MATH 257': makeCourse('Linear Algebra', {
    A: taughtBy('Poe, L', '20001', TEN_AM),
    B: taughtBy('Poe, L', '20002', ELEVEN_AM),
  }),
  'RHET 105': makeCourse('Writing', { C: makeSection('30001', []) }),
});

let schedule: Schedule;
const NO_PREVIEW: OverlayCrnsContextValue = [null, (): void => undefined];

function Page({ initial }: { initial: Partial<Schedule> }): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [current, setCurrent] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    desiredCourses: ['CS 225', 'MATH 257'],
    colorMap: { 'CS 225': '#111111', 'MATH 257': '#222222' },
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
      <Header
        currentTab={0}
        onChangeTab={(): void => undefined}
        onToggleMenu={(): void => undefined}
        tabs={[]}
        captureRef={{ current: null }}
      />
      <OverlayCrnsContext.Provider value={NO_PREVIEW}>
        <CourseContainer />
        <CombinationContainer />
      </OverlayCrnsContext.Provider>
    </ScheduleContext.Provider>
  );
}

async function visit(initial: Partial<Schedule> = {}): Promise<void> {
  // The list of suggestions is only as long as its container,
  // which has no size in tests
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(500);
  jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(250);
  jest.spyOn(Course.prototype, 'fetchGpa').mockResolvedValue({});
  render(<Page initial={initial} />);
  await act(() => Promise.resolve());
}

const click = (element: Element | null | undefined): void => {
  if (!element) throw new Error('There is nothing to click');
  fireEvent.click(element);
};
/** Shows the sections of a course, which it returns */
function openCourse(id: string): Element {
  const course = document.getElementById(`${id}-remove`)?.closest('.Course');
  if (!course) throw new Error(`${id} is not in the list`);
  click(course.querySelector('[aria-label="Show Sections"]'));
  return course;
}
const EXCLUDE = '[aria-label="Exclude from Combinations"]';
/** What it says above the list of suggestions */
const getAdvice = (): string | undefined =>
  document.querySelector('.combinations-text')?.textContent ?? undefined;
const getSuggestions = (): (string | null)[] =>
  Array.from(document.querySelectorAll('.combination')).map((suggestion) =>
    suggestion.getAttribute('aria-label')
  );

describe('sections', () => {
  it('can be selected and unselected one by one', async () => {
    await visit({ pinnedCrns: ['10001', '20001'] });
    openCourse('CS 225');
    click(screen.getByLabelText('Select ADB'));
    expect(schedule.pinnedCrns).toEqual(['10001', '20001', '10003']);
    click(screen.getByLabelText('Unselect AL1'));
    expect(schedule.pinnedCrns).toEqual(['20001', '10003']);
  });

  it('are unselected when they are excluded', async () => {
    await visit({ pinnedCrns: ['10001', '10002'], excludedCrns: ['20002'] });
    openCourse('CS 225');
    const row = screen.getByLabelText('Unselect ADA').closest('.Section');
    click(row?.querySelector(EXCLUDE));
    expect(schedule.excludedCrns).toEqual(['20002', '10002']);
    expect(schedule.pinnedCrns).toEqual(['10001']);
  });

  it('are unselected when their instructor is excluded', async () => {
    await visit({ pinnedCrns: ['10001', '10002'], excludedCrns: ['20002'] });
    openCourse('CS 225');
    click(
      screen.getByText('Roe, K').closest('.ActionRow')?.querySelector(EXCLUDE)
    );
    expect(schedule.excludedCrns).toEqual(['20002', '10002', '10003']);
    expect(schedule.pinnedCrns).toEqual(['10001']);
  });
});

describe('courses', () => {
  it('take their sections with them when they are removed', async () => {
    await visit({
      pinnedCrns: ['10001', '20001'],
      excludedCrns: ['10003', '20002'],
    });
    click(document.getElementById('CS 225-remove'));
    expect(schedule).toEqual({
      ...defaultSchedule,
      desiredCourses: ['MATH 257'],
      pinnedCrns: ['20001'],
      excludedCrns: ['20002'],
      colorMap: { 'MATH 257': '#222222' },
    });
  });

  it('can have another color', async () => {
    await visit();
    click(document.getElementById('MATH 257-color'));
    click(screen.getByLabelText('Dark red'));
    expect(schedule.colorMap).toEqual({
      'CS 225': '#111111',
      'MATH 257': '#9F0500',
    });
  });

  it('are added next to the others', async () => {
    await visit({ pinnedCrns: ['10001'] });
    const input = screen.getByPlaceholderText(/^Add a course/);
    fireEvent.change(input, { target: { value: 'rhet105' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(() => Promise.resolve());
    expect(schedule.desiredCourses).toEqual(['CS 225', 'MATH 257', 'RHET 105']);
    expect(schedule.pinnedCrns).toEqual(['10001']);
    expect(schedule.colorMap).toEqual({
      'CS 225': '#111111',
      'MATH 257': '#222222',
      'RHET 105': expect.any(String) as string,
    });
  });
});

describe('suggestions', () => {
  it('add to the sections that are selected already', async () => {
    await visit({ pinnedCrns: ['10001', '10002'] });
    expect(getSuggestions()).toEqual(['Schedule 1, MATH 257 B']);
    click(document.querySelector('.combination'));
    expect(schedule.pinnedCrns).toEqual(['10001', '10002', '20002']);
  });

  it('leave time for events', async () => {
    const work = { start: 11 * 60, end: 12 * 60 };
    await visit({
      desiredCourses: ['MATH 257'],
      events: [{ id: '1', name: 'Work', period: work, days: ['M'] }],
    });
    expect(getSuggestions()).toEqual(['Schedule 1, MATH 257 A']);
    expect(getAdvice()).toBeUndefined();
  });

  it('say so if nothing fits', async () => {
    // Both are at 10 AM
    await visit({ pinnedCrns: ['10002'], excludedCrns: ['20002'] });
    expect(getSuggestions()).toEqual([]);
    expect(getAdvice()).toMatch(/^No combination fits\./);
  });

  it('can be sorted in three ways', async () => {
    await visit();
    for (const [index, name] of [
      [2, 'Latest Beginning'],
      [1, 'Earliest Ending'],
      [0, 'Most Compact'],
    ] as const) {
      click(document.querySelector('.CombinationContainer .Select > .text'));
      const options = Array.from(
        document.querySelectorAll('.CombinationContainer .option__button')
      );
      click(options.find(({ textContent }) => textContent === name));
      expect(schedule.sortingOptionIndex).toBe(index);
    }
  });

  it('can be started over, without what was excluded', async () => {
    await visit({ pinnedCrns: ['10001'], excludedCrns: ['20002'] });
    click(screen.getByText('Reset Sections'));
    click(screen.getByText('Reset'));
    expect(schedule.pinnedCrns).toEqual([]);
    expect(schedule.excludedCrns).toEqual(['20002']);
  });
});

describe('the header', () => {
  it('copies the CRN of every selected section', async () => {
    await visit({ pinnedCrns: ['10001', '10002', '20002'] });
    click(screen.getByLabelText('Export'));
    click(screen.getByText('Copy CRNs to clipboard'));
    expect(copy).toHaveBeenCalledWith('10001, 10002, 20002');
  });

  it('can also copy a single CRN', async () => {
    await visit({ pinnedCrns: ['20001'] });
    click(screen.getByLabelText('Export'));
    click(screen.getByText('Copy CRNs to clipboard'));
    expect(copy).toHaveBeenCalledWith('20001');
  });

  it('counts the credits of a lecture and its discussion once', async () => {
    await visit({ pinnedCrns: ['10001', '10002', '20002'] });
    expect(document.querySelector('.Header .credits')?.textContent).toBe(
      '6 Credits'
    );
    // It has 3, not 6
    expect(document.querySelector('.Course .credits')?.textContent).toBe(
      '3 Credits'
    );
  });
});
