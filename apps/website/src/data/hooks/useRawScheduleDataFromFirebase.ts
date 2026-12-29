import { Immutable } from 'immer';

import { SignedIn } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState } from '../../types';
import { schedulesCollection } from '../firebase';
import migrateScheduleData from '../migrations';
import { AnyScheduleData, defaultScheduleData, ScheduleData } from '../types';
import useFirestoreDoc, { SetDoc } from './useFirestoreDoc';
import { getCurrentRawScheduleFromStorage } from './useRawScheduleDataFromStorage';

type HookResult = {
  rawScheduleData: Immutable<AnyScheduleData> | null;
  setRawScheduleData: SetDoc<AnyScheduleData>;
};

/**
 * Gets the current schedule data from Firebase.
 * A new account starts with the schedules in this browser.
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
  if (state.type !== 'loaded') return state;

  const { data, setData } = state.result;
  return {
    type: 'loaded',
    result: { rawScheduleData: data, setRawScheduleData: setData },
  };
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
