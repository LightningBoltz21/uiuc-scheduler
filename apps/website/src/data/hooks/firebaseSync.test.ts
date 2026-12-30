import { act, renderHook } from '@testing-library/react';

import { SignedIn } from '../../contexts/account';
import { FriendData, ScheduleData } from '../types';
import useRawFriendDataFromFirebase from './useRawFriendDataFromFirebase';
import useRawScheduleDataFromFirebase from './useRawScheduleDataFromFirebase';

// Both hooks sync one Firebase document, and only the terms matter here
type Doc = { terms: Record<string, unknown> };
type Edit = (current: Doc | null) => Doc | null;

let mockReport: (doc: {
  data: () => unknown;
  metadata: { fromCache: boolean };
}) => void;
let mockCreatedDocs = 0;
/** The changed fields and their new values, for each save */
const mockSaves: [field: string, value: unknown][][] = [];

jest.mock('../firebase', () => {
  const collection = {
    doc: (): unknown => ({
      onSnapshot: (_: unknown, listener: typeof mockReport): (() => void) => {
        mockReport = listener;
        return () => undefined;
      },
      update: (...fieldsAndValues: unknown[]): Promise<void> => {
        const save: (typeof mockSaves)[number] = [];
        for (let i = 0; i < fieldsAndValues.length; i += 2) {
          save.push([String(fieldsAndValues[i]), fieldsAndValues[i + 1]]);
        }
        mockSaves.push(save);
        return Promise.resolve();
      },
    }),
  };
  class FieldPath {
    path: string;

    constructor(...names: string[]) {
      this.path = names.join('/');
    }

    toString(): string {
      return this.path;
    }
  }
  const FieldValue = {
    delete: (): string => 'DELETED',
    arrayUnion: (...items: string[]): unknown => ({ added: items }),
    arrayRemove: (...items: string[]): unknown => ({ removed: items }),
  };
  return {
    firebase: { firestore: { FieldPath, FieldValue } },
    firebaseConfig: {},
    isAuthEnabled: true,
    schedulesCollection: collection,
    friendsCollection: collection,
    db: {
      runTransaction: (): Promise<void> => {
        mockCreatedDocs += 1;
        return Promise.resolve();
      },
    },
  };
});

const account = { type: 'signedIn', id: 'user' } as SignedIn;

// Firebase always reports a new object, even if nothing is different
const report = (...terms: string[]): void =>
  mockReport({
    data: () => ({ terms: Object.fromEntries(terms.map((t) => [t, {}])) }),
    metadata: { fromCache: false },
  });
const reportMissing = (fromCache: boolean): void =>
  mockReport({ data: () => undefined, metadata: { fromCache } });
const addTerm =
  (term: string): Edit =>
  (current) => ({ terms: { ...current?.terms, [term]: {} } });
const termsOf = (doc: unknown): string[] => Object.keys((doc as Doc).terms);

type HookResult = [unknown, (edit: Edit) => void] | null;

function useSchedules(): HookResult {
  const state = useRawScheduleDataFromFirebase(account);
  if (state.type !== 'loaded') return null;
  const { rawScheduleData, setRawScheduleData } = state.result;
  return [
    rawScheduleData,
    (edit): void => setRawScheduleData((c) => edit(c) as ScheduleData),
  ];
}

function useFriends(): HookResult {
  const state = useRawFriendDataFromFirebase(account);
  if (state.type !== 'loaded') return null;
  const { rawFriendData, setFriendData } = state.result;
  return [
    rawFriendData,
    (edit): void => setFriendData((c) => edit(c) as FriendData),
  ];
}

describe.each([
  ['schedules', useSchedules],
  ['friends', useFriends],
])('syncing %s', (_, useSynced) => {
  let renders = 0;
  let shown: () => string[];
  let edit: (change: Edit) => void;

  beforeEach(() => {
    mockSaves.length = 0;
    renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useSynced();
    });
    shown = (): string[] => termsOf(result.current?.[0]);
    edit = (change): void => result.current?.[1](change);
    act(() => report('1'));
  });

  it('renders once per edit, even though Firebase reports it back', () => {
    act(() => edit(addTerm('2')));
    const before = renders;
    act(() => report('1', '2'));
    expect(renders).toBe(before);
    expect(shown()).toEqual(['1', '2']);
  });

  it('shows changes from another device', () => {
    act(() => report('1', '3'));
    expect(shown()).toEqual(['1', '3']);
  });

  it('skips edits that change nothing', () => {
    const before = renders;
    act(() => edit((current) => current));
    expect(renders).toBe(before);
    expect(mockSaves).toEqual([]);
  });

  it('saves only what each edit changed', () => {
    act(() => edit(addTerm('2')));
    act(() => edit(addTerm('3')));
    act(() => {
      edit(addTerm('4'));
      edit(addTerm('5'));
    });
    expect(shown()).toEqual(['1', '2', '3', '4', '5']);
    // Another device could have changed the other terms
    expect(mockSaves).toEqual([
      [['terms/2', {}]],
      [['terms/3', {}]],
      [['terms/4', {}]],
      [['terms/5', {}]],
    ]);
  });
});

it('only creates a document if the server says that there is none', () => {
  const { result } = renderHook(useSchedules);
  act(() => reportMissing(true));
  expect(mockCreatedDocs).toBe(0);
  expect(result.current).toBeNull();

  act(() => reportMissing(false));
  expect(mockCreatedDocs).toBe(1);
});

it('removes the rest of a schedule that was deleted on another device', () => {
  mockSaves.length = 0;
  const complete = { name: 'Plan', createdAt: '2026-12-01', schedule: {} };
  // This tab was still changing the other one, which only saved its courses
  const leftover = { schedule: { desiredCourses: ['CS 225'] } };
  const { result } = renderHook(useSchedules);
  act(() =>
    mockReport({
      data: () => ({ terms: { 1: { versions: { complete, leftover } } } }),
      metadata: { fromCache: false },
    })
  );
  expect(result.current?.[0]).toEqual({
    terms: { 1: { versions: { complete } } },
  });
  expect(mockSaves).toEqual([[['terms/1/versions/leftover', 'DELETED']]]);

  // Edits don't see it either
  let edited: Doc | null = null;
  act(() =>
    result.current?.[1]((current) => {
      edited = current;
      return current;
    })
  );
  expect(edited).toEqual({ terms: { 1: { versions: { complete } } } });
});
