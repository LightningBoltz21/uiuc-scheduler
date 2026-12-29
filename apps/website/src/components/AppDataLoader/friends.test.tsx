import React, { useContext } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import AppDataLoader from '.';
import {
  FriendContext,
  FriendsStatusContext,
  ScheduleContext,
} from '../../contexts';
import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { asMockFunction, disableLogging } from '../../utils/tests';

jest.mock('axios');
jest.mock('../../data/hooks/useFirebaseAuth');
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));
// Sends new friend data from the database, like when a friend shares a schedule
let mockSendFriendData: (data: unknown) => void;
// A signed-in user with a friend who shared a schedule for Spring 2027
jest.mock('../../data/firebase', () => {
  const collection = (name: string, data: unknown): unknown => ({
    doc: (): unknown => ({
      onSnapshot: (
        _: unknown,
        onNext: (doc: unknown) => void
      ): (() => void) => {
        const send = (next: unknown): void => onNext({ data: () => next });
        if (name === 'friends') mockSendFriendData = send;
        send(data);
        return (): void => undefined;
      },
      set: (): Promise<void> => Promise.resolve(),
    }),
  });
  const versions = {
    mine: {
      name: 'Primary',
      createdAt: '2026-12-01T00:00:00.000Z',
      friends: {},
      schedule: {
        desiredCourses: [],
        pinnedCrns: [],
        excludedCrns: [],
        events: [],
        colorMap: {},
        sortingOptionIndex: 0,
      },
    },
  };
  return {
    firebaseConfig: {},
    isAuthEnabled: true,
    loadFirestore: (): Promise<void> => Promise.resolve(),
    auth: { currentUser: { getIdToken: (): string => 'token' } },
    schedulesCollection: collection('schedules', {
      version: 3,
      terms: { '202702': { versions }, '202608': { versions } },
    }),
    friendsCollection: collection('friends', {
      terms: {
        '202702': { accessibleSchedules: { friend: ['theirs'] } },
        '202608': { accessibleSchedules: {} },
      },
      info: { friend: { name: 'Alma', email: 'alma@example.com' } },
    }),
  };
});

const TERM_DATA = {
  courses: { 'CS 225': ['Data Structures', {}, []] },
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
  version: 3,
};
const FRIEND_SCHEDULES = {
  friend: { versions: { theirs: { name: 'Their plan', schedule: {} } } },
};

let setTerm: (next: string) => void;
let renders: string[] = [];

function Screen(): React.ReactElement {
  const [{ term, oscar }, scheduleSetters] = useContext(ScheduleContext);
  const [{ friends }] = useContext(FriendContext);
  const status = useContext(FriendsStatusContext);
  setTerm = scheduleSetters.setTerm;

  const names = Object.values(friends).map(({ name }) => name);
  const text = `${term}: ${
    oscar.courses.length
  } course, friends ${status}: ${names.join()}`;
  renders.push(text);
  return <div>{text}</div>;
}

const app = (
  <AppDataLoader>
    <Screen />
  </AppDataLoader>
);

// The request to the friends service that hasn't been answered yet
type FriendsRequest = {
  answer: (response: { data: unknown }) => void;
  fail: (error: Error) => void;
};
let request: FriendsRequest | null = null;

// Waits until the app has asked for the friends, and then responds
async function respond(how: (pending: FriendsRequest) => void): Promise<void> {
  await waitFor(() => expect(request).not.toBeNull());
  await act(async () => {
    how(request as FriendsRequest);
    request = null;
    await Promise.resolve();
  });
}
const answerFriends = (): Promise<void> =>
  respond(({ answer }) => answer({ data: { ...FRIEND_SCHEDULES } }));

describe('loading friends in the background', () => {
  beforeEach(() => {
    window.localStorage.clear();
    renders = [];
    request = null;
    asMockFunction(useFirebaseAuth).mockReturnValue({
      type: 'loaded',
      result: {
        type: 'signedIn',
        id: 'me',
        name: null,
        email: null,
        provider: null,
        signOut: () => undefined,
        getToken: () => Promise.resolve('token'),
      },
    });
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith('/index.json')
          ? {
              terms: [
                { term: '202702', name: 'Spring 2027' },
                { term: '202608', name: 'Fall 2026' },
              ],
            }
          : {
              ...TERM_DATA,
              // Data with the same date as the loaded data is skipped
              updatedAt: url.endsWith('/202702.json')
                ? '2026-12-28T05:48:35.810Z'
                : '2026-12-28T06:12:01.334Z',
            },
      })
    );
    asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          request = { answer: resolve, fail: reject };
        })
    );
  });

  it('shows the app before the friends have loaded', async () => {
    render(app);
    await screen.findByText('202702: 1 course, friends loading:');

    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');
  });

  it('keeps the app usable when the friends service is down', async () => {
    disableLogging();
    render(app);
    await screen.findByText('202702: 1 course, friends loading:');

    await respond(({ fail }) => fail(new Error('service is down')));
    await screen.findByText('202702: 1 course, friends error:');
  });

  it('keeps the app on screen when a friend shares another schedule', async () => {
    render(app);
    await screen.findByText('202702: 1 course, friends loading:');
    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');

    act(() =>
      mockSendFriendData({
        terms: {
          '202702': { accessibleSchedules: { friend: ['theirs', 'another'] } },
        },
        info: { friend: { name: 'Alma', email: 'alma@example.com' } },
      })
    );
    screen.getByText('202702: 1 course, friends loading:');
    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');
  });

  it("doesn't show the friends from another term", async () => {
    render(app);
    await screen.findByText('202702: 1 course, friends loading:');
    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');

    act(() => setTerm('202608'));
    await screen.findByText('202608: 1 course, friends loaded:');

    // Going back asks for them again
    act(() => setTerm('202702'));
    await screen.findByText('202702: 1 course, friends loading:');
    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');

    expect(
      renders.filter((text) => /^202608.*Alma|loading: Alma/.test(text))
    ).toEqual([]);
  });

  it('settles instead of rendering again and again', async () => {
    render(app);
    await screen.findByText('202702: 1 course, friends loading:');
    await answerFriends();
    await screen.findByText('202702: 1 course, friends loaded: Alma');
    expect(renders.length).toBeLessThan(10);
  });
});
