import { act, renderHook } from '@testing-library/react';
import cloneDeep from 'lodash/cloneDeep';
import set from 'lodash/set';

import { SignedIn } from '../../contexts/account';
import {
  docs,
  firebaseStandIn,
  report,
  reportUser,
} from '../../utils/testFirestore';
import { disableLogging } from '../../utils/tests';
import { saveAccount } from '../savedAccount';
import { defaultSchedule, Schedule, ScheduleData } from '../types';
import useAccount from './useAccount';
import useFirebaseAuth from './useFirebaseAuth';
import useRawScheduleDataFromFirebase from './useRawScheduleDataFromFirebase';
import { SCHEDULE_DATA_LOCAL_STORAGE_KEY } from './useRawScheduleDataFromStorage';

// Checks which schedules end up in the cloud

jest.mock(
  '../firebase',
  () =>
    jest.requireActual<typeof import('../../utils/testFirestore')>(
      '../../utils/testFirestore'
    ).firebaseStandIn
);

const ann = { type: 'signedIn', id: 'uid-1', name: 'Ann' } as SignedIn;
const MINE = 'schedules/uid-1';
const THEIRS = 'schedules/uid-2';

const makeData = (pinnedCrns: string[]): ScheduleData => ({
  version: 3,
  terms: {
    202702: {
      versions: {
        sv_1: {
          name: 'Primary',
          friends: {},
          createdAt: '2026-12-01T00:00:00.000Z',
          schedule: {
            ...(defaultSchedule as Schedule),
            desiredCourses: ['CS 225'],
            pinnedCrns,
          },
        },
      },
    },
  },
});
const PINNED = 'terms.202702.versions.sv_1.schedule.pinnedCrns'.split('.');

/** Shows Ann's schedules, and returns a function that selects sections */
function openSchedules(): (pinnedCrns: string[]) => void {
  const { result } = renderHook(() => useRawScheduleDataFromFirebase(ann));
  act(() => report(MINE));
  return (pinnedCrns) => {
    if (result.current.type !== 'loaded') throw new Error('not loaded');
    const { setRawScheduleData } = result.current.result;
    act(() =>
      setRawScheduleData((current) =>
        set(cloneDeep(current as ScheduleData), PINNED, pinnedCrns)
      )
    );
  };
}

const saveInBrowser = (data: unknown): void =>
  window.localStorage.setItem(
    SCHEDULE_DATA_LOCAL_STORAGE_KEY,
    JSON.stringify(data)
  );
const settle = (): Promise<void> => act(() => Promise.resolve());

describe('the schedules of an account', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete docs[MINE];
    docs[THEIRS] = makeData(['9']);
  });
  afterEach(() => {
    // Nobody else's schedules ever change
    expect(docs[THEIRS]).toEqual(makeData(['9']));
    expect(Object.keys(docs).sort()).toEqual([MINE, THEIRS]);
  });

  it('are saved after each edit', () => {
    docs[MINE] = makeData(['1', '2']);
    const select = openSchedules();
    select(['1', '2', '3']);
    expect(docs[MINE]).toEqual(makeData(['1', '2', '3']));
    select(['1', '3']);
    expect(docs[MINE]).toEqual(makeData(['1', '3']));
    select(['4']);
    expect(docs[MINE]).toEqual(makeData(['4']));
  });

  it('keep what another device did in the meantime', () => {
    docs[MINE] = makeData(['1', '2']);
    const select = openSchedules();
    // This tab was asleep, and doesn't know about it yet
    docs[MINE] = makeData(['1', '2', '7']);
    select(['1']);
    expect(docs[MINE]).toEqual(makeData(['1', '7']));
  });

  it('start with the ones in this browser', async () => {
    saveInBrowser(makeData(['5']));
    openSchedules();
    await settle();
    expect(docs[MINE]).toEqual(makeData(['5']));
  });

  it('are never replaced, if another device was faster', async () => {
    saveInBrowser(makeData(['5']));
    renderHook(() => useRawScheduleDataFromFirebase(ann));
    act(() => {
      report(MINE);
      docs[MINE] = makeData(['1']);
    });
    await settle();
    expect(docs[MINE]).toEqual(makeData(['1']));
  });
});

it('says so if a new account cannot be saved', async () => {
  disableLogging();
  delete docs[MINE];
  jest
    .spyOn(firebaseStandIn.db, 'runTransaction')
    .mockRejectedValue(new Error('permission-denied'));
  const { result } = renderHook(() => useRawScheduleDataFromFirebase(ann));
  act(() => report(MINE));
  await settle();
  expect(result.current).toMatchObject({
    type: 'error',
    overview: 'Error: permission-denied',
  });
  jest.restoreAllMocks();
});

describe('signing out leaves nothing in the browser', () => {
  beforeEach(() => {
    window.localStorage.clear();
    saveInBrowser(makeData(['5']));
    saveAccount(ann, makeData(['1']));
  });

  it('for the next person', async () => {
    const { result } = renderHook(useFirebaseAuth);
    act(() => reportUser({ uid: ann.id, providerData: [] }));
    if (result.current.type !== 'loaded') throw new Error('not signed in');
    const { signOut } = result.current.result as SignedIn;
    act(() => signOut());
    await settle();
    expect(window.localStorage).toHaveLength(0);
  });

  it('even while it is still connecting to the account', async () => {
    const { result } = renderHook(useAccount);
    if (result.current.type !== 'loaded') throw new Error('not shown');
    const { id, signOut } = result.current.result as SignedIn;
    expect(id).toBe(ann.id);
    act(() => signOut());
    await settle();
    expect(window.localStorage).toHaveLength(0);
  });
});
