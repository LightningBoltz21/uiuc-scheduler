import produce, { castDraft, Immutable } from 'immer';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { SignedIn } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState } from '../../types';
import addGuestSchedules from '../addGuestSchedules';
import { db, schedulesCollection } from '../firebase';
import { unmarkGuest } from '../guestMark';
import migrateScheduleData from '../migrations';
import {
  asSeededSampleSchedule,
  SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY,
  SampleScheduleRecord,
  SeededSampleSchedule,
} from '../sampleSchedule';
import {
  AnyScheduleData,
  defaultSchedule,
  defaultScheduleData,
  ScheduleData,
} from '../types';
import useFirestoreDoc, { SetDoc } from './useFirestoreDoc';
import { getCurrentRawScheduleFromStorage } from './useRawScheduleDataFromStorage';

type HookResult = {
  rawScheduleData: Immutable<AnyScheduleData> | null;
  setRawScheduleData: SetDoc<AnyScheduleData>;
};

// Sign-ins whose schedules from before were added. Doing it again could bring
// back a schedule that was deleted since then.
const finishedSignIns = new WeakSet<SignedIn>();

/**
 * Gets the current schedule data from Firebase.
 * A new account starts with the schedules in this browser,
 * and they are added to an account that already has some.
 * Do not call this function in a non-root component;
 * it should only be called once in a root component (i.e. <App>).
 */
export default function useRawScheduleDataFromFirebase(
  account: SignedIn
): LoadingState<HookResult> {
  const state = useFirestoreDoc<AnyScheduleData>(
    account,
    schedulesCollection,
    getLocalScheduleData,
    'schedule data'
  );
  const result = state.type === 'loaded' ? state.result : null;
  const data = result?.data ?? null;
  const setData = result?.setData;

  const cleanData = useMemo(() => data && withoutLeftovers(data), [data]);
  const setCleanData = useCallback<SetDoc<AnyScheduleData>>(
    (next) =>
      setData?.((current) => {
        if (!(next instanceof Function)) return next;
        return next(current && castDraft(withoutLeftovers(current)));
      }),
    [setData]
  );
  useEffect(() => {
    // An edit without changes, which only saves the clean data
    if (cleanData !== data) setCleanData((current) => current);
  }, [cleanData, data, setCleanData]);

  // Do this before showing the account's schedules,
  // so that the schedule that is on the screen stays there
  const [isAddingGuest, setIsAddingGuest] = useState(
    () => account.hasJustSignedIn && !finishedSignIns.has(account)
  );
  const isLoaded = data !== null;
  useEffect(() => {
    if (!isAddingGuest || !isLoaded) return;
    const guestData = getLocalScheduleData(account.id);
    const sample = getLocalSample();
    setCleanData(
      (current) =>
        current && castDraft(addGuestSchedules(current, guestData, sample))
    );
    finishedSignIns.add(account);
    setIsAddingGuest(false);
    // Until the cloud has them, the next visit has to try again
    db.waitForPendingWrites().then(unmarkGuest, () => undefined);
  }, [account, isAddingGuest, isLoaded, setCleanData]);

  if (state.type !== 'loaded') return state;
  if (isAddingGuest) return { type: 'loading' };
  return {
    type: 'loaded',
    result: { rawScheduleData: cleanData, setRawScheduleData: setCleanData },
  };
}

/**
 * Removes what's left of schedules that were deleted on another device while
 * they were still being edited here. Only the edited fields are saved then,
 * so the rest of the schedule is missing.
 */
function withoutLeftovers(
  data: Immutable<AnyScheduleData>
): Immutable<AnyScheduleData> {
  return produce(data, ({ terms }) => {
    Object.values(terms).forEach(({ versions = {} }) => {
      Object.entries(versions).forEach(([id, version]) => {
        const isComplete =
          version.name !== undefined &&
          version.schedule !== undefined &&
          Object.keys(defaultSchedule).every((key) => key in version.schedule);
        // Every schedule gets this when it's created, and it never changes
        if (version.createdAt === undefined && !isComplete) delete versions[id];
      });
    });
  });
}

function getLocalScheduleData(accountId: string): Immutable<ScheduleData> {
  try {
    const rawScheduleData = getCurrentRawScheduleFromStorage();
    if (rawScheduleData === null) return defaultScheduleData;
    return migrateScheduleData(rawScheduleData);
  } catch (err) {
    softError(
      new ErrorWithFields({
        message:
          'failed to imperatively get current schedule data during account seeding',
        source: err,
        fields: { accountId },
      })
    );
    return defaultScheduleData;
  }
}

function getLocalSample(): SeededSampleSchedule | null {
  try {
    const json = window.localStorage.getItem(SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY);
    return asSeededSampleSchedule(
      JSON.parse(json ?? 'null') as SampleScheduleRecord | null
    );
  } catch {
    return null;
  }
}
