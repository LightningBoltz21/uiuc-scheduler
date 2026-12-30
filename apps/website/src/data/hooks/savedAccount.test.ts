import { act, renderHook } from '@testing-library/react';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../beans/Oscar';
import { AccountContextValue, SignedIn } from '../../contexts/account';
import { LoadingState } from '../../types';
import { asMockFunction } from '../../utils/tests';
import { getSavedAccount, saveAccount } from '../savedAccount';
import { defaultSchedule, ScheduleData } from '../types';
import useAccount from './useAccount';
import useCloudSchedules from './useCloudSchedules';
import useFirebaseAuth from './useFirebaseAuth';
import useRawScheduleDataFromFirebase from './useRawScheduleDataFromFirebase';

jest.mock('./useFirebaseAuth');
jest.mock('./useRawScheduleDataFromFirebase');

const ME = {
  type: 'signedIn',
  id: 'me',
  name: 'Me',
  email: 'me@example.com',
  provider: 'password',
} as SignedIn;
const makeSchedules = (...courses: string[]): ScheduleData => ({
  version: 3,
  terms: {
    202702: {
      versions: {
        sv_1: {
          name: 'Primary',
          friends: {},
          createdAt: '2026-12-01T00:00:00.000Z',
          schedule: {
            ...(defaultSchedule as ScheduleData['terms'][string]['versions'][string]['schedule']),
            desiredCourses: courses,
          },
        },
      },
    },
  },
});
const OLD = makeSchedules('CS 124');
const NEW = makeSchedules('CS 124', 'CS 225');

describe('useAccount', () => {
  let state: LoadingState<AccountContextValue>;
  beforeEach(() => {
    window.localStorage.clear();
    state = { type: 'loading' };
    asMockFunction(useFirebaseAuth).mockImplementation(() => state);
  });

  it('is the account of the last visit until Firebase answers', () => {
    saveAccount(ME, OLD);
    const { result, rerender } = renderHook(() => useAccount());
    expect(result.current).toMatchObject({
      type: 'loaded',
      result: { type: 'signedIn', id: 'me', email: 'me@example.com' },
    });
    const before = result.current;
    rerender();
    expect(result.current).toEqual(before);

    state = { type: 'loaded', result: ME };
    rerender();
    expect(result.current).toBe(state);
  });

  it('waits like before if there is no copy', () => {
    const { result } = renderHook(() => useAccount());
    expect(result.current.type).toBe('loading');
  });

  it('forgets the copy once the account is signed out', () => {
    saveAccount(ME, OLD);
    state = { type: 'loaded', result: { type: 'signedOut' } };
    const { result } = renderHook(() => useAccount());
    expect(result.current).toBe(state);
    expect(getSavedAccount()).toBeNull();
  });
});

describe('useCloudSchedules', () => {
  type CloudState = ReturnType<typeof useRawScheduleDataFromFirebase>;
  let state: CloudState;
  const setCloudData = jest.fn();
  const answerWith = (rawScheduleData: ScheduleData): CloudState => ({
    type: 'loaded',
    result: { rawScheduleData, setRawScheduleData: setCloudData },
  });
  beforeEach(() => {
    window.localStorage.clear();
    state = { type: 'loading' };
    asMockFunction(useRawScheduleDataFromFirebase).mockImplementation(
      () => state
    );
  });

  it('shows the copy, which cannot be edited, until the cloud answers', () => {
    saveAccount(ME, OLD);
    const { result, rerender } = renderHook(() => useCloudSchedules(ME));
    if (result.current.type !== 'loaded') throw new Error('not loaded');
    expect(result.current.result.isViewOnly).toBe(true);
    expect(result.current.result.rawScheduleData).toEqual(OLD);

    const { setRawScheduleData } = result.current.result;
    act(() => setRawScheduleData(NEW));
    expect(result.current.result.rawScheduleData).toEqual(OLD);
    expect(setCloudData).not.toHaveBeenCalled();
    expect(getSavedAccount()?.scheduleData).toEqual(OLD);

    state = answerWith(NEW);
    rerender();
    expect(result.current).toEqual({
      type: 'loaded',
      result: {
        rawScheduleData: NEW,
        setRawScheduleData: setCloudData,
        isViewOnly: false,
      },
    });
    // This is what the next visit starts with
    expect(getSavedAccount()?.scheduleData).toEqual(NEW);
  });

  it('never shows the copy of another account', () => {
    saveAccount({ ...ME, id: 'someone else' }, OLD);
    const { result } = renderHook(() => useCloudSchedules(ME));
    expect(result.current.type).toBe('loading');
  });

  it('keeps no copy of an empty account', () => {
    saveAccount(ME, OLD);
    state = answerWith(makeSchedules());
    renderHook(() => useCloudSchedules(ME));
    expect(getSavedAccount()).toBeNull();
  });

  it('keeps no old copy if the new one does not fit', () => {
    saveAccount(ME, OLD);
    const setItem = jest.spyOn(Storage.prototype, 'setItem');
    setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    state = answerWith(NEW);
    renderHook(() => useCloudSchedules(ME));
    expect(getSavedAccount()).toBeNull();
  });

  it.each(['nonsense', 'null', '{}', '{"account":{"id":"me"}}'])(
    'ignores a broken copy: %s',
    (text) => {
      window.localStorage.setItem('saved-account', text);
      const { result } = renderHook(() => useCloudSchedules(ME));
      expect(result.current.type).toBe('loading');
    }
  );
});
