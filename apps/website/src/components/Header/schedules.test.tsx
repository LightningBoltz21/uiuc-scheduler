import React, { useContext } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import Header from '.';
import AppDataLoader from '../AppDataLoader';
import { ScheduleContext } from '../../contexts';
import { SCHEDULE_DATA_LOCAL_STORAGE_KEY } from '../../data/hooks/useRawScheduleDataFromStorage';
import { UI_STATE_LOCAL_STORAGE_KEY } from '../../data/hooks/useUIStateFromStorage';
import {
  defaultSchedule,
  ScheduleData,
  ScheduleVersion,
} from '../../data/types';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeTermData } from '../../utils/testOscar';

// Uses the menus in the header like a visitor does,
// and checks what is left in the browser afterwards

jest.mock('axios');
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));
// Working out where they go takes most of the time in tests
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));

// In no particular order, and the winter term starts before the spring one
const TERMS = [
  { term: '202608', name: 'Fall 2026' },
  { term: '202702', name: 'Spring 2027' },
  { term: '202712', name: 'Winter 2026-2027' },
];
const FRIENDS: ScheduleVersion['friends'] = {
  ann: { status: 'Accepted', email: 'ann@example.com' },
  ben: { status: 'Pending', email: 'ben@example.com' },
};
const makeVersion = (
  name: string,
  day: string,
  course: string
): ScheduleVersion => ({
  name,
  friends: FRIENDS,
  createdAt: `2026-12-${day}T00:00:00.000Z`,
  schedule: {
    ...(defaultSchedule as ScheduleVersion['schedule']),
    desiredCourses: [course],
    pinnedCrns: [`CRN of ${course}`],
  },
});
const SAVED: ScheduleData = {
  version: 3,
  terms: {
    '202702': {
      // The cloud sorts them by ID, not by when they were made
      versions: {
        second: makeVersion('Second', '02', 'CS 173'),
        third: makeVersion('Third', '03', 'CS 225'),
        z_first: makeVersion('First', '01', 'CS 124'),
      },
    },
    '202608': {
      versions: {
        fall1: makeVersion('Fall one', '01', 'MATH 221'),
        fall2: makeVersion('Fall two', '02', 'MATH 231'),
      },
    },
  },
};

/** Lists the saved schedules of a term, from the oldest to the newest */
function getSaved(term = '202702'): string[] {
  const { terms } = JSON.parse(
    window.localStorage.getItem(SCHEDULE_DATA_LOCAL_STORAGE_KEY) ?? ''
  ) as ScheduleData;
  return Object.values(terms[term]?.versions ?? {})
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .map(({ name, friends, schedule: { desiredCourses, pinnedCrns } }) =>
      [
        `${name}:`,
        ...desiredCourses,
        `(${pinnedCrns.join()})`,
        ...Object.keys(friends),
      ].join(' ')
    );
}
const FIRST = 'First: CS 124 (CRN of CS 124) ann ben';
const SECOND = 'Second: CS 173 (CRN of CS 173) ann ben';
const THIRD = 'Third: CS 225 (CRN of CS 225) ann ben';

const find = (selector: string): Element => {
  const element = document.querySelector(selector);
  if (element === null) throw new Error(`There is no ${selector}`);
  return element;
};
const click = (selector: string): boolean => fireEvent.click(find(selector));
const TERM = '.semester';
const SCHEDULE = '.version-switch';
const getChosen = (menu: string): string | null =>
  find(`${menu} > .text`).textContent;
/** Opens a menu and lists its options */
function openMenu(menu: string): HTMLElement[] {
  click(`${menu} > .text`);
  return Array.from(find(menu).querySelectorAll('.option__button'));
}
function choose(menu: string, name: string): void {
  const option = openMenu(menu).find((item) => item.textContent === name);
  if (option === undefined) throw new Error(`There is no ${name}`);
  fireEvent.click(option);
}

/** What the course search and the share dialog do */
function OtherButtons(): React.ReactElement {
  const [
    { desiredCourses, currentVersion },
    { patchSchedule, deleteFriendRecord },
  ] = useContext(ScheduleContext);
  const addCourse = (): void =>
    patchSchedule({ desiredCourses: [...desiredCourses, 'RHET 105'] });
  const removeAnn = (): void => deleteFriendRecord(currentVersion, 'ann');
  return (
    <>
      <button type="button" id="add-course" onClick={addCourse}>
        Add a course
      </button>
      <button type="button" id="remove-ann" onClick={removeAnn}>
        Remove Ann
      </button>
    </>
  );
}

/** Visits the site, with a schedule that was open last in some terms */
async function visit(open: Record<string, string> = {}): Promise<void> {
  if (Object.keys(open).length > 0) {
    const versionStates = Object.fromEntries(
      Object.entries(open).map(([term, id]) => [term, { currentVersion: id }])
    );
    window.localStorage.setItem(
      UI_STATE_LOCAL_STORAGE_KEY,
      JSON.stringify({ currentTerm: '202702', versionStates })
    );
  }
  render(
    <AppDataLoader>
      <Header
        currentTab={0}
        onChangeTab={(): void => undefined}
        onToggleMenu={(): void => undefined}
        tabs={[]}
        captureRef={{ current: null }}
      />
      <OtherButtons />
    </AppDataLoader>
  );
  await waitFor(() => find(SCHEDULE));
}

describe('the schedules in the header', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(
      SCHEDULE_DATA_LOCAL_STORAGE_KEY,
      JSON.stringify(SAVED)
    );
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith('/index.json')
          ? { terms: TERMS }
          : makeTermData({ 'CS 225': makeCourse('Data Structures', {}) }),
      })
    );
  });

  it('start with the latest term and its first schedule', async () => {
    await visit();
    expect(getChosen(TERM)).toBe('Spring 2027');
    expect(openMenu(TERM).map((option) => option.textContent)).toEqual([
      'Spring 2027',
      'Winter 2026-2027',
      'Fall 2026',
    ]);
    expect(getChosen(SCHEDULE)).toBe('First');
    expect(openMenu(SCHEDULE).map((option) => option.textContent)).toEqual([
      'First',
      'Second',
      'Third',
      'New Schedule',
    ]);
  });

  it('open the last one again, in every term', async () => {
    await visit({ '202608': 'fall2', '202702': 'third' });
    expect(getChosen(SCHEDULE)).toBe('Third');
    choose(SCHEDULE, 'Second');
    expect(getChosen(SCHEDULE)).toBe('Second');

    choose(TERM, 'Fall 2026');
    await waitFor(() => expect(getChosen(SCHEDULE)).toBe('Fall two'));
    choose(TERM, 'Spring 2027');
    await waitFor(() => expect(getChosen(SCHEDULE)).toBe('Second'));
  });

  it('stay when opening a term for the first time', async () => {
    await visit({ '202702': 'second' });
    choose(TERM, 'Winter 2026-2027');
    await waitFor(() => expect(getChosen(SCHEDULE)).toBe('Primary'));
    expect(getSaved('202712')).toEqual(['Primary: ()']);
    expect(getSaved('202702')).toEqual([FIRST, SECOND, THIRD]);
    expect(getSaved('202608')).toHaveLength(2);
  });

  it('only change the open one when adding a course', async () => {
    await visit({ '202702': 'third' });
    click('#add-course');
    expect(getSaved()).toEqual([
      FIRST,
      SECOND,
      'Third: CS 225 RHET 105 (CRN of CS 225) ann ben',
    ]);
  });

  it('can be added', async () => {
    await visit({ '202702': 'second' });
    choose(SCHEDULE, 'New Schedule');
    expect(getChosen(SCHEDULE)).toBe('Secondary');
    expect(getSaved()).toEqual([FIRST, SECOND, THIRD, 'Secondary: ()']);
  });

  it('can be copied, without sharing the copy', async () => {
    await visit({ '202702': 'second' });
    openMenu(SCHEDULE);
    click('#third-copy');
    expect(getChosen(SCHEDULE)).toBe('Copy of Third');
    expect(getSaved()).toEqual([
      FIRST,
      SECOND,
      THIRD,
      'Copy of Third: CS 225 (CRN of CS 225)',
    ]);
  });

  it('can be renamed', async () => {
    await visit({ '202702': 'second' });
    openMenu(SCHEDULE);
    click('#third-edit');
    const input = screen.getByPlaceholderText('Third');
    fireEvent.change(input, { target: { value: 'Backup' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getSaved()).toEqual([
      FIRST,
      SECOND,
      THIRD.replace(/^Third/, 'Backup'),
    ]);
    expect(getChosen(SCHEDULE)).toBe('Second');
  });

  it('can be deleted while another one is open', async () => {
    await visit({ '202702': 'second' });
    openMenu(SCHEDULE);
    click('#third-delete');
    screen.getByText(/^Are you sure you want to delete schedule “Third”\?$/);
    fireEvent.click(screen.getByText('Delete'));
    expect(getSaved()).toEqual([FIRST, SECOND]);
    expect(getChosen(SCHEDULE)).toBe('Second');
  });

  it('open the one before after being deleted', async () => {
    await visit({ '202702': 'third' });
    openMenu(SCHEDULE);
    click('#third-delete');
    fireEvent.click(screen.getByText('Delete'));
    expect(getSaved()).toEqual([FIRST, SECOND]);
    await waitFor(() => expect(getChosen(SCHEDULE)).toBe('Second'));
  });

  it('can stop being shared with one friend', async () => {
    await visit({ '202702': 'second' });
    click('#remove-ann');
    expect(getSaved()).toEqual([FIRST, SECOND.replace(' ann', ''), THIRD]);
  });
});
