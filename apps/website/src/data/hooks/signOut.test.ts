import { act, renderHook } from '@testing-library/react';

import { SignedIn } from '../../contexts/account';
import useFirebaseAuth from './useFirebaseAuth';

let mockReportUser: (user: unknown) => void;
let mockFinishSaving: () => void;
const mockSignOut = jest.fn();
jest.mock('../firebase', () => ({
  firebase: {
    auth: (): unknown => ({
      onAuthStateChanged: (listener: typeof mockReportUser): (() => void) => {
        mockReportUser = listener;
        return () => undefined;
      },
      signOut: (): Promise<void> => {
        mockSignOut();
        return Promise.resolve();
      },
    }),
  },
  firebaseConfig: {},
  isAuthEnabled: true,
  db: {
    waitForPendingWrites: (): Promise<void> =>
      new Promise((resolve) => {
        mockFinishSaving = resolve;
      }),
  },
}));

/** Lets everything happen that doesn't need more time */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function clickSignOut(): void {
  const { result } = renderHook(useFirebaseAuth);
  act(() => mockReportUser({ uid: 'user', providerData: [] }));
  if (result.current.type !== 'loaded') throw new Error('not signed in');
  (result.current.result as SignedIn).signOut();
}

describe('signing out right after an edit', () => {
  let confirm: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    window.localStorage.setItem('schedule-data', '{}');
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits until the edit is saved', async () => {
    clickSignOut();
    await settle();
    expect(mockSignOut).not.toHaveBeenCalled();

    mockFinishSaving();
    await settle();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(window.localStorage).toHaveLength(0);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['stays signed in', false],
    ['signs out anyway', true],
  ])('asks if it cannot be saved, and %s', async (_, isConfirmed) => {
    confirm.mockReturnValue(isConfirmed);
    clickSignOut();
    await settle();
    jest.advanceTimersByTime(60000);
    await settle();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledTimes(isConfirmed ? 1 : 0);
    expect(window.localStorage).toHaveLength(isConfirmed ? 0 : 1);
  });
});
