import { act, renderHook } from '@testing-library/react';
import axios from 'axios';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../beans/Oscar';
import useDownloadOscarData from './useDownloadOscarData';
import useCompareStateFromStorage, {
  COMPARE_STORAGE_KEY,
} from './useCompareStateFromStorage';
import useRawFriendScheduleDataFromFirebaseFunction from './useRawFriendScheduleDataFromFirebaseFunction';
import { asMockFunction } from '../../utils/tests';

jest.mock('axios');
jest.mock('../firebase', () => ({
  firebaseConfig: {},
  auth: { currentUser: { getIdToken: (): string => 'token' } },
}));

const TERM_DATA = {
  courses: {},
  caches: {
    periods: [],
    dateRanges: [],
    scheduleTypes: [],
    campuses: [],
    attributes: [],
    gradeBases: [],
    locations: [],
    finalDates: [],
    finalTimes: [],
  },
  updatedAt: '2026-12-28T05:48:35.810Z',
  version: 3,
};

const HOUR_MS = 60 * 60 * 1000;

let hidden = false;
function setHidden(next: boolean): void {
  hidden = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

// Lets a minute pass at a time, so that promises can settle in between
async function passTime(ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += 60 * 1000) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      jest.advanceTimersByTime(60 * 1000);
      for (let i = 0; i < 20; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  hidden = false;
  jest.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('refreshing in the background', () => {
  it('pauses course data refreshes while the tab is hidden', async () => {
    // eslint-disable-next-line jest/unbound-method
    const get = asMockFunction(axios.get).mockResolvedValue({
      data: TERM_DATA,
    });
    const { unmount } = renderHook(() => useDownloadOscarData('202702'));
    await passTime(HOUR_MS);
    expect(get).toHaveBeenCalledTimes(4);

    setHidden(true);
    get.mockClear();
    await passTime(8 * HOUR_MS);
    expect(get).toHaveBeenCalledTimes(0);

    // Catches up as soon as the user comes back, and then carries on
    setHidden(false);
    await passTime(60 * 1000);
    expect(get).toHaveBeenCalledTimes(1);
    await passTime(HOUR_MS);
    expect(get).toHaveBeenCalledTimes(5);
    unmount();
  });

  it('pauses friend schedule refreshes while the tab is hidden', async () => {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, 'true');
    const request = asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockResolvedValue({ data: {} });
    const termFriendData = { friend: ['version'] };
    const { unmount } = renderHook(() =>
      useRawFriendScheduleDataFromFirebaseFunction({
        currentTerm: '202702',
        termFriendData,
      })
    );
    await passTime(HOUR_MS);
    expect(request).toHaveBeenCalledTimes(12);

    setHidden(true);
    request.mockClear();
    await passTime(8 * HOUR_MS);
    expect(request).toHaveBeenCalledTimes(0);

    setHidden(false);
    await passTime(60 * 1000);
    expect(request).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('only refreshes friend schedules while comparing schedules', async () => {
    const request = asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockResolvedValue({ data: {} });
    const termFriendData = { friend: ['version'] };
    const { unmount } = renderHook(() =>
      useRawFriendScheduleDataFromFirebaseFunction({
        currentTerm: '202702',
        termFriendData,
      })
    );
    const { result: compareState } = renderHook(() =>
      useCompareStateFromStorage({})
    );
    const setCompare = (next: boolean): void =>
      act(() =>
        compareState.current.setCompareState(
          next,
          undefined,
          undefined,
          undefined
        )
      );

    // They still load once, so that they are there when comparing is turned on
    await passTime(8 * HOUR_MS);
    expect(request).toHaveBeenCalledTimes(1);

    // Catches up as soon as it is turned on, and then carries on
    setCompare(true);
    await passTime(60 * 1000);
    expect(request).toHaveBeenCalledTimes(2);
    await passTime(HOUR_MS);
    expect(request).toHaveBeenCalledTimes(14);

    setCompare(false);
    await passTime(8 * HOUR_MS);
    expect(request).toHaveBeenCalledTimes(14);
    unmount();
  });
});
