import React, { useContext } from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';

import AppDataLoader from '.';
import { AccountContext, ScheduleContext } from '../../contexts';
import { SignedIn } from '../../contexts/account';
import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { getSavedAccount } from '../../data/savedAccount';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeTermData } from '../../utils/testOscar';

jest.mock('axios');
jest.mock('../../data/hooks/useFirebaseAuth');
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));
// Answers for an account from the database, which the tests send by hand
const mockSend: Record<string, (data: unknown) => void> = {};
jest.mock('../../data/firebase', () => {
  const collection = (name: string): unknown => ({
    doc: (id: string): unknown => ({
      onSnapshot: (
        _: unknown,
        onNext: (doc: unknown) => void
      ): (() => void) => {
        mockSend[`${name}/${id}`] = (data): void =>
          onNext({ data: () => data, metadata: { fromCache: false } });
        return (): void => undefined;
      },
    }),
  });
  return {
    firebaseConfig: {},
    isAuthEnabled: true,
    loadFirestore: (): Promise<void> => Promise.resolve(),
    auth: { currentUser: null },
    schedulesCollection: collection('schedules'),
    friendsCollection: collection('friends'),
  };
});

const account = (id: string): SignedIn => ({
  type: 'signedIn',
  id,
  name: id,
  email: `${id}@example.com`,
  provider: 'password',
  signOut: () => undefined,
  getToken: () => Promise.resolve('token'),
});
const signIn = (id: string): void => {
  const result = account(id);
  asMockFunction(useFirebaseAuth).mockReturnValue({ type: 'loaded', result });
};
const schedules = (course: string): unknown => ({
  version: 3,
  terms: {
    202702: {
      versions: {
        [`sv_${course}`]: {
          name: 'Primary',
          createdAt: '2026-12-01T00:00:00.000Z',
          friends: {},
          schedule: {
            desiredCourses: [course],
            pinnedCrns: [],
            excludedCrns: [],
            events: [],
            colorMap: {},
            sortingOptionIndex: 0,
          },
        },
      },
    },
  },
});

let renders: string[] = [];
function Screen(): React.ReactElement {
  const { id } = useContext(AccountContext) as SignedIn;
  const [{ desiredCourses }] = useContext(ScheduleContext);
  const text = `${id}: ${desiredCourses.join()}`;
  renders.push(text);
  return <div>{text}</div>;
}
const app = (): React.ReactElement => (
  <AppDataLoader>
    <Screen />
  </AppDataLoader>
);

describe('switching to another account', () => {
  beforeEach(() => {
    window.localStorage.clear();
    renders = [];
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith('/index.json')
          ? { terms: [{ term: '202702', name: 'Spring 2027' }] }
          : makeTermData({
              'CS 225': makeCourse('A', {}),
              'ECON 102': makeCourse('B', {}),
            }),
      })
    );
  });

  // A tab that was asleep only hears about the new account
  it('never shows or saves the schedules of the previous one', async () => {
    signIn('ann');
    const { rerender } = render(app());
    await screen.findByText('skeleton');
    await act(() => Promise.resolve());
    act(() => mockSend['schedules/ann']?.(schedules('CS 225')));
    await screen.findByText('ann: CS 225');

    signIn('ben');
    rerender(app());
    await act(() => Promise.resolve());
    expect(getSavedAccount()?.account.id).not.toBe('ben');

    act(() => mockSend['schedules/ben']?.(schedules('ECON 102')));
    await screen.findByText('ben: ECON 102');
    expect(renders).not.toContain('ben: CS 225');
  });
});
