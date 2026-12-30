import React, { useContext } from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';
import mockClone from 'lodash/cloneDeep';
import mockSet from 'lodash/set';

import AppDataLoader from '.';
import { ScheduleContext } from '../../contexts';
import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { defaultSchedule, ScheduleVersion } from '../../data/types';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeTermData } from '../../utils/testOscar';

// Opens a term that another device has used in the meantime

jest.mock('axios');
jest.mock('../../data/hooks/useFirebaseAuth');
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));

type Doc = { terms: Record<string, unknown> };
type Docs = { schedules: Doc; friends: Doc };
// What is in the cloud, and what this device knows of it
let mockCloud: Docs;
let mockSeen: Docs;
jest.mock('../../data/firebase', () => {
  const collection = (name: keyof Docs): unknown => ({
    doc: (): unknown => ({
      onSnapshot: (
        _: unknown,
        onNext: (doc: unknown) => void
      ): (() => void) => {
        const data = mockSeen[name];
        onNext({ data: () => data, metadata: { fromCache: false } });
        return (): void => undefined;
      },
      update: (...fieldsAndValues: unknown[]): Promise<void> => {
        for (let i = 0; i < fieldsAndValues.length; i += 2) {
          const { names } = fieldsAndValues[i] as { names: string[] };
          mockSet(mockCloud[name], names, mockClone(fieldsAndValues[i + 1]));
        }
        return Promise.resolve();
      },
    }),
  });
  class FieldPath {
    names: string[];

    constructor(...names: string[]) {
      this.names = names;
    }
  }
  return {
    firebase: { firestore: { FieldPath, FieldValue: {} } },
    firebaseConfig: {},
    isAuthEnabled: true,
    loadFirestore: (): Promise<void> => Promise.resolve(),
    auth: { currentUser: { getIdToken: (): string => 'token' } },
    schedulesCollection: collection('schedules'),
    friendsCollection: collection('friends'),
  };
});

const makeVersion = (name: string, course: string): unknown => ({
  name,
  createdAt: '2026-12-01T00:00:00.000Z',
  friends: {},
  schedule: { ...defaultSchedule, desiredCourses: [course] },
});
const spring = { versions: { sv_spring: makeVersion('Primary', 'CS 225') } };
const fall = {
  versions: {
    sv_fall: makeVersion('Primary', 'ECON 102'),
    sv_other: makeVersion('Plan B', 'CS 225'),
  },
};

let setTerm: (next: string) => void;
let rename: (name: string) => void;
function Screen(): React.ReactElement {
  const [{ term, currentVersion, desiredCourses }, setters] =
    useContext(ScheduleContext);
  setTerm = setters.setTerm;
  rename = (name): void => setters.renameVersion(currentVersion, name);
  return <div>{`${term}: ${desiredCourses.join() || 'empty'}`}</div>;
}

describe('opening a term before the changes of another device are here', () => {
  beforeEach(() => {
    window.localStorage.clear();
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
    const courses = {
      'CS 225': makeCourse('A', {}),
      'ECON 102': makeCourse('B', {}),
    };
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
          : makeTermData(courses),
      })
    );
    asMockFunction(
      axios as unknown as () => Promise<unknown>
    ).mockResolvedValue({ data: {} });
  });

  it('keeps the schedules that were made there', async () => {
    mockSeen = {
      schedules: { version: 3, terms: { 202702: spring } } as Doc,
      friends: { terms: {}, info: {} } as Doc,
    };
    mockCloud = mockClone(mockSeen);
    render(
      <AppDataLoader>
        <Screen />
      </AppDataLoader>
    );
    await screen.findByText('202702: CS 225');

    mockCloud.schedules.terms['202608'] = mockClone(fall);
    act(() => setTerm('202608'));
    await screen.findByText('202608: empty');
    act(() => rename('Mine'));

    const { versions } = mockCloud.schedules.terms['202608'] as {
      versions: Record<string, ScheduleVersion>;
    };
    expect(versions).toMatchObject(fall.versions);
    // The one that was made here is saved as well
    expect(Object.values(versions).map(({ name }) => name)).toEqual([
      'Primary',
      'Plan B',
      'Mine',
    ]);
    expect(mockCloud.schedules.terms['202702']).toEqual(spring);
  });
});
