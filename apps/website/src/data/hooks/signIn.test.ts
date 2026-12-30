import { act, renderHook } from '@testing-library/react';

import { SignedIn } from '../../contexts/account';
import { defaultSchedule, Schedule, ScheduleData } from '../types';
import useFirebaseAuth from './useFirebaseAuth';
import useRawScheduleDataFromFirebase from './useRawScheduleDataFromFirebase';
import { SCHEDULE_DATA_LOCAL_STORAGE_KEY } from './useRawScheduleDataFromStorage';

let mockReportUser: (user: unknown) => void;
let mockReportDoc: (doc: unknown) => void;
let mockSaves = 0;
let mockCloudHasEdits: Promise<void>;

jest.mock('../firebase', () => {
  class FieldPath {}
  const doc = {
    onSnapshot: (_: unknown, listener: typeof mockReportDoc): (() => void) => {
      mockReportDoc = listener;
      return () => undefined;
    },
    update: (): Promise<void> => {
      mockSaves += 1;
      return Promise.resolve();
    },
  };
  const auth = {
    onAuthStateChanged: (listener: typeof mockReportUser): (() => void) => {
      mockReportUser = listener;
      return () => undefined;
    },
  };
  return {
    firebase: {
      auth: (): unknown => auth,
      firestore: { FieldPath, FieldValue: {} },
    },
    firebaseConfig: {},
    isAuthEnabled: true,
    schedulesCollection: { doc: (): unknown => doc },
    db: { waitForPendingWrites: (): Promise<void> => mockCloudHasEdits },
  };
});

const makeData = (id: string, course: string): ScheduleData => ({
  version: 3,
  terms: {
    202702: {
      versions: {
        [id]: {
          name: 'Primary',
          friends: {},
          createdAt: '2026-12-01T00:00:00.000Z',
          schedule: {
            ...(defaultSchedule as Schedule),
            desiredCourses: [course],
          },
        },
      },
    },
  },
});

const user = { uid: 'user', providerData: [] };

/** Lets the page find out that the cloud has its edits */
const settle = (): Promise<void> => act(() => Promise.resolve());

const makeGuestSchedule = (): void =>
  window.localStorage.setItem(
    SCHEDULE_DATA_LOCAL_STORAGE_KEY,
    JSON.stringify(makeData('guest', 'CS 225'))
  );

/** Signs in after being signed out, or starts out signed in */
function getAccount({
  wasSignedOut,
  whileSignedOut,
}: {
  wasSignedOut: boolean;
  whileSignedOut?: () => void;
}): SignedIn {
  const { result } = renderHook(useFirebaseAuth);
  if (wasSignedOut) act(() => mockReportUser(null));
  whileSignedOut?.();
  act(() => mockReportUser(user));
  if (result.current.type !== 'loaded') throw new Error('not signed in');
  return result.current.result as SignedIn;
}

/** The IDs of the account's schedules once they're shown for the first time */
function loadSchedules(account: SignedIn): string[] {
  const shown: string[][] = [];
  const { unmount } = renderHook(() => {
    const state = useRawScheduleDataFromFirebase(account);
    if (state.type !== 'loaded') return;
    const { terms } = state.result.rawScheduleData as ScheduleData;
    shown.push(Object.keys(terms['202702']?.versions ?? {}));
  });
  act(() =>
    mockReportDoc({
      data: () => makeData('cloud', 'MATH 241'),
      metadata: { fromCache: false },
    })
  );
  unmount();
  return shown[0] ?? [];
}

describe('signing in', () => {
  beforeEach(() => {
    mockSaves = 0;
    mockCloudHasEdits = Promise.resolve();
    window.localStorage.clear();
    makeGuestSchedule();
  });

  it('keeps the schedule that was made before, but only adds it once', () => {
    const account = getAccount({ wasSignedOut: true });
    expect(loadSchedules(account)).toEqual(['cloud', 'guest']);
    expect(mockSaves).toBe(1);

    // It could have been deleted since then
    expect(loadSchedules(account)).toEqual(['cloud']);
    expect(mockSaves).toBe(1);
  });

  it('keeps it if the page was closed while it was still connecting', async () => {
    getAccount({ wasSignedOut: true });

    const nextVisit = getAccount({ wasSignedOut: false });
    expect(loadSchedules(nextVisit)).toEqual(['cloud', 'guest']);
    expect(mockSaves).toBe(1);
    await settle();

    // It could have been deleted since then
    const thirdVisit = getAccount({ wasSignedOut: false });
    expect(loadSchedules(thirdVisit)).toEqual(['cloud']);
    expect(mockSaves).toBe(1);
  });

  it('keeps it if the page was closed before the cloud had it', async () => {
    mockCloudHasEdits = new Promise(() => {
      // Never, like without a connection
    });
    const account = getAccount({ wasSignedOut: true });
    expect(loadSchedules(account)).toEqual(['cloud', 'guest']);
    await settle();

    const nextVisit = getAccount({ wasSignedOut: false });
    expect(loadSchedules(nextVisit)).toEqual(['cloud', 'guest']);
  });

  it('keeps it if it was made after signing out on the same page', () => {
    const account = getAccount({
      wasSignedOut: true,
      whileSignedOut: () => {
        // Signing out does this
        window.localStorage.clear();
        makeGuestSchedule();
      },
    });
    expect(loadSchedules(account)).toEqual(['cloud', 'guest']);
  });

  it('ignores old schedules in this browser on later visits', () => {
    const account = getAccount({ wasSignedOut: false });
    expect(loadSchedules(account)).toEqual(['cloud']);
    expect(mockSaves).toBe(0);
  });
});
