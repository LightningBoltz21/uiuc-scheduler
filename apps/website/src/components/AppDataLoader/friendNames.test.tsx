import React, { useContext } from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';
import cloneDeep from 'lodash/cloneDeep';

import AppDataLoader from '.';
import {
  FriendContext,
  FriendContextValue,
  ScheduleContext,
} from '../../contexts';
import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { defaultSchedule } from '../../data/types';
import { docs, report } from '../../utils/testFirestore';
import { makeCourse, makeTermData } from '../../utils/testOscar';
import { asMockFunction } from '../../utils/tests';

// Checks what is saved about the friends who shared their schedules

jest.mock('axios');
jest.mock('../../data/hooks/useFirebaseAuth');
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));
jest.mock(
  '../../data/firebase',
  () =>
    jest.requireActual<typeof import('../../utils/testFirestore')>(
      '../../utils/testFirestore'
    ).firebaseStandIn
);

const FRIENDS = 'friends/me';
const ALMA = { name: 'Alma', email: 'alma@example.com' };
const BEN = { name: 'Ben', email: 'ben@example.com' };
const SHARED = {
  '202702': { accessibleSchedules: { alma: ['a1'], ben: ['b1'] } },
};

let setTerm: (next: string) => void;
let friendSetters: FriendContextValue[1];
function Screen(): React.ReactElement {
  const [{ term }, setters] = useContext(ScheduleContext);
  const [{ friends }, nextFriendSetters] = useContext(FriendContext);
  setTerm = setters.setTerm;
  friendSetters = nextFriendSetters;
  const list = Object.values(friends).map(
    ({ name, email, versions }) =>
      `${name || 'no name'} (${email}): ${Object.keys(versions).join()}`
  );
  return <div>{[`${term}:`, ...list].join(' ')}</div>;
}

/** Opens the site for someone who has these names for their friends */
async function visit(info: Record<string, unknown>): Promise<void> {
  docs[FRIENDS] = cloneDeep({ terms: SHARED, info });
  render(
    <AppDataLoader>
      <Screen />
    </AppDataLoader>
  );
  await screen.findByText('skeleton');
  await act(() => Promise.resolve());
  act(() => report('schedules/me'));
  await act(async () => {
    report(FRIENDS);
    await Promise.resolve();
  });
}

describe('friends', () => {
  beforeEach(() => {
    window.localStorage.clear();
    const versions = {
      mine: {
        name: 'Primary',
        createdAt: '2026-12-01T00:00:00.000Z',
        friends: {},
        schedule: { ...defaultSchedule, desiredCourses: ['CS 225'] },
      },
    };
    const terms = { '202702': { versions }, '202608': { versions } };
    docs['schedules/me'] = { version: 3, terms };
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
          : makeTermData({ 'CS 225': makeCourse('Data Structures', {}) }),
      })
    );
    // The schedules of the friends
    const makePlan = (id: string): unknown => ({
      versions: { [id]: { name: 'Plan', schedule: defaultSchedule } },
    });
    asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockResolvedValue({
      data: { alma: makePlan('a1'), ben: makePlan('b1') },
    });
  });

  it('are shown with their names, and can be renamed', async () => {
    await visit({ alma: ALMA, ben: BEN });
    await screen.findByText(
      '202702: Alma (alma@example.com): a1 Ben (ben@example.com): b1'
    );
    act(() => friendSetters.renameFriend('ben', 'Benny'));
    expect(docs[FRIENDS]).toEqual({
      terms: SHARED,
      info: { alma: ALMA, ben: { ...BEN, name: 'Benny' } },
    });
  });

  it('keep their names when one of them has none yet', async () => {
    await visit({ alma: ALMA });
    await screen.findByText(
      '202702: Alma (alma@example.com): a1 no name (): b1'
    );
    expect(docs[FRIENDS]).toEqual({
      terms: SHARED,
      info: { alma: ALMA, ben: { name: '', email: '' } },
    });
  });

  it('are kept when opening a term without any', async () => {
    await visit({ alma: ALMA, ben: BEN });
    await screen.findByText(/^202702: Alma/);
    act(() => setTerm('202608'));
    await screen.findByText('202608:');
    await act(() => Promise.resolve());
    expect(docs[FRIENDS]).toEqual({
      terms: { ...SHARED, '202608': { accessibleSchedules: {} } },
      info: { alma: ALMA, ben: BEN },
    });
  });
});
