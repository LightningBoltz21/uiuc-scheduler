import React, { useContext } from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';

import ConnectingBanner from '.';
import AppDataLoader from '../AppDataLoader';
import { ScheduleContext } from '../../contexts';
import { SignedIn } from '../../contexts/account';
import { UI_STATE_LOCAL_STORAGE_KEY } from '../../data/hooks/useUIStateFromStorage';
import { saveAccount } from '../../data/savedAccount';
import {
  defaultSchedule,
  Schedule,
  ScheduleData,
  ScheduleVersion,
} from '../../data/types';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeTermData } from '../../utils/testOscar';

jest.mock('axios');
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));

// What Firebase says once the connection is there
let mockReportUser: (user: unknown) => void;
let mockReportSchedules: (doc: unknown) => void;
jest.mock('../../data/firebase', () => {
  const never = (): (() => void) => () => undefined;
  const makeCollection = (onSnapshot: unknown): unknown => ({
    doc: (): unknown => ({ onSnapshot }),
  });
  return {
    firebaseConfig: {},
    isAuthEnabled: true,
    auth: { currentUser: null },
    firebase: {
      auth: (): unknown => ({
        onAuthStateChanged: (report: typeof mockReportUser): (() => void) => {
          mockReportUser = report;
          return () => undefined;
        },
      }),
    },
    loadFirestore: (): Promise<void> => Promise.resolve(),
    friendsCollection: makeCollection(never),
    schedulesCollection: makeCollection(
      (_: unknown, report: typeof mockReportSchedules): (() => void) => {
        mockReportSchedules = report;
        return () => undefined;
      }
    ),
  };
});

const makeVersion = (course: string): ScheduleVersion => ({
  name: 'Primary',
  friends: {},
  createdAt: '2026-12-01T00:00:00.000Z',
  schedule: { ...(defaultSchedule as Schedule), desiredCourses: [course] },
});
const makeData = (course: string): ScheduleData => ({
  version: 3,
  terms: { 202702: { versions: { mine: makeVersion(course) } } },
});

function Courses(): React.ReactElement {
  const [{ desiredCourses }] = useContext(ScheduleContext);
  return <p>{`My courses: ${desiredCourses.join()}`}</p>;
}
const BANNER = /^Connecting to your account/;

it('shows the last schedules while connecting to the account', async () => {
  // What the last visit saved in this browser
  saveAccount({ id: 'uid-1', name: 'Ann' } as SignedIn, makeData('CS 225'));
  window.localStorage.setItem(
    UI_STATE_LOCAL_STORAGE_KEY,
    JSON.stringify({
      currentTerm: '202702',
      versionStates: { 202702: { currentVersion: 'mine' } },
    })
  );
  // eslint-disable-next-line jest/unbound-method
  asMockFunction(axios.get).mockImplementation((url) =>
    Promise.resolve({
      data: url.endsWith('/index.json')
        ? { terms: [{ term: '202702', name: 'Spring 2027' }] }
        : makeTermData({ 'CS 225': makeCourse('Data Structures', {}) }),
    })
  );
  render(
    <AppDataLoader>
      <ConnectingBanner />
      <Courses />
    </AppDataLoader>
  );
  await screen.findByText('My courses: CS 225');
  // Most of the time, it's faster than this
  expect(screen.queryByText(BANNER)).toBeNull();
  await screen.findByText(BANNER, {}, { timeout: 3000 });

  await act(async () => {
    mockReportUser({ uid: 'uid-1', displayName: 'Ann', email: null });
    await Promise.resolve();
  });
  screen.getByText(BANNER);
  await act(async () => {
    mockReportSchedules({
      data: () => makeData('MATH 257'),
      metadata: { fromCache: false },
    });
    await Promise.resolve();
  });
  screen.getByText('My courses: MATH 257');
  expect(screen.queryByText(BANNER)).toBeNull();
});
