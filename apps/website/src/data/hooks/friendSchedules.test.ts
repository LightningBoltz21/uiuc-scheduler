import { act, renderHook } from '@testing-library/react';
import axios from 'axios';

import { COMPARE_STORAGE_KEY } from './useCompareStateFromStorage';
import useRawFriendScheduleDataFromFirebaseFunction from './useRawFriendScheduleDataFromFirebaseFunction';
import { asMockFunction, disableLogging } from '../../utils/tests';

// Loads the schedules of friends from a pretend server

jest.mock('axios');
jest.mock('../firebase', () => ({
  firebaseConfig: { projectId: 'my-project' },
  auth: { currentUser: { getIdToken: (): string => 'my token' } },
}));

const FRIENDS: Record<string, Record<string, string[]>> = {
  '202702': { alma: ['plan', 'backup'] },
  '202608': { ben: ['fall'] },
};
type Request = { method: string; url: string; headers: object; data: string };
let requests: { term: string }[] = [];
let isOnline = true;
// What friends added since the website was opened
let added: string[] = [];
// Every term that was drawn with friends, even for a moment
let drawn: [string, unknown][] = [];

// Answers with the names of the schedules that it was asked for
const answer = async ({ data }: Request): Promise<unknown> => {
  const request = JSON.parse(data.replace(/^data=/, '')) as {
    term: string;
    friends: Record<string, string[]>;
  };
  requests.push(request);
  await Promise.resolve();
  if (!isOnline) throw new Error('Network Error');
  const friends = Object.entries(request.friends).map(([id, versions]) => [
    id,
    [...versions, ...added].map((version) => `${version} in ${request.term}`),
  ]);
  return { data: Object.fromEntries(friends) as unknown };
};

/** Lets the time pass, and everything that waits for it finish */
const pass = (seconds: number): Promise<void> =>
  act(async () => {
    jest.advanceTimersByTime(seconds * 1000);
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });

/** Opens the website in a term, and returns how to switch to another one */
function open(currentTerm: string): {
  switchTo: (term: string) => void;
  getFriends: () => unknown;
  close: () => void;
} {
  const { result, rerender, unmount } = renderHook(
    (term: string) => {
      const state = useRawFriendScheduleDataFromFirebaseFunction({
        currentTerm: term,
        termFriendData: FRIENDS[term] ?? {},
      });
      if (state.type === 'loaded') {
        drawn.push([term, state.result.friendScheduleData]);
      }
      return state;
    },
    { initialProps: currentTerm }
  );
  return {
    switchTo: rerender,
    getFriends: (): unknown =>
      result.current.type === 'loaded'
        ? result.current.result.friendScheduleData
        : result.current.type,
    close: unmount,
  };
}
const SPRING = { alma: ['plan in 202702', 'backup in 202702'] };
const FALL = { ben: ['fall in 202608'] };

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  requests = [];
  drawn = [];
  isOnline = true;
  added = [];
  asMockFunction(
    axios as unknown as (request: Request) => Promise<unknown>
  ).mockImplementation(answer);
});
afterEach(() => {
  jest.useRealTimers();
});

describe("friends' schedules", () => {
  it('come from the server', async () => {
    const { getFriends, close } = open('202702');
    expect(getFriends()).toBe('loading');
    await pass(0);
    expect(getFriends()).toEqual(SPRING);
    expect(requests).toEqual([
      { IDToken: 'my token', term: '202702', friends: FRIENDS['202702'] },
    ]);
    expect(axios).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: expect.stringMatching(/\/fetchFriendSchedules$/) as unknown,
        // With any other type, browsers ask the server for permission first
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
    );
    close();
  });

  it('are the ones of the term on the screen', async () => {
    const { getFriends, switchTo, close } = open('202702');
    await pass(0);
    switchTo('202608');
    expect(getFriends()).toBe('loading');
    await pass(0);
    expect(getFriends()).toEqual(FALL);
    expect(drawn).not.toContainEqual(['202608', SPRING]);
    expect(drawn).toContainEqual(['202608', FALL]);
    close();
  });

  it('still load when the connection comes back', async () => {
    disableLogging();
    isOnline = false;
    const { getFriends, close } = open('202702');
    await pass(0);
    expect(getFriends()).toBe('error');
    isOnline = true;
    await pass(10);
    expect(getFriends()).toEqual(SPRING);
    close();
  });

  it('are only drawn again when a friend changed something', async () => {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, 'true');
    const { getFriends, close } = open('202702');
    await pass(0);
    const before = drawn.length;
    await pass(5 * 60);
    await pass(5 * 60);
    expect(requests).toHaveLength(3);
    expect(drawn).toHaveLength(before);

    added = ['new'];
    await pass(5 * 60);
    expect(getFriends()).toEqual({
      alma: [...SPRING.alma, 'new in 202702'],
    });
    close();
  });

  it('come back after the list of friends changes', async () => {
    asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockImplementation(() => Promise.resolve({ data: { ...SPRING } }));
    const { result, rerender, unmount } = renderHook(
      (termFriendData: Record<string, string[]>) =>
        useRawFriendScheduleDataFromFirebaseFunction({
          currentTerm: '202702',
          termFriendData,
        }),
      {
        initialProps: { alma: ['plan', 'backup'] } as Record<string, string[]>,
      }
    );
    await pass(0);
    // A new friend, whose schedules don't exist anymore
    rerender({ alma: ['plan', 'backup'], ben: ['gone'] });
    expect(result.current.type).toBe('loading');
    await pass(0);
    expect(result.current.type).toBe('loaded');
    unmount();
  });

  // Each request costs money
  it('stop loading after too many requests, but only for a moment', async () => {
    disableLogging();
    const { getFriends, switchTo, close } = open('202702');
    for (let i = 0; i < 10; i++) {
      switchTo('202608');
      // eslint-disable-next-line no-await-in-loop
      await pass(0);
      switchTo('202702');
      // eslint-disable-next-line no-await-in-loop
      await pass(0);
    }
    expect(requests.length).toBeLessThan(15);
    expect(getFriends()).toBe('error');

    requests = [];
    await pass(10);
    switchTo('202608');
    await pass(0);
    expect(getFriends()).toEqual(FALL);
    expect(requests).toHaveLength(1);
    close();
  });
});
