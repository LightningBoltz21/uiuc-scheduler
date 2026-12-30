import { Immutable } from 'immer';
import { useEffect, useState } from 'react';

import { SignedIn } from '../../contexts/account';
import { LoadingState } from '../../types';
import {
  forgetSavedAccount,
  getSavedAccount,
  saveAccount,
} from '../savedAccount';
import { AnyScheduleData, LATEST_SCHEDULE_DATA_VERSION } from '../types';
import { SetDoc } from './useFirestoreDoc';
import useRawScheduleDataFromFirebase from './useRawScheduleDataFromFirebase';
import { isScheduleDataEmpty } from './useSeedSampleSchedule';

type HookResult = {
  rawScheduleData: Immutable<AnyScheduleData> | null;
  setRawScheduleData: SetDoc<AnyScheduleData>;
  /** Whether this is a copy from an earlier visit, which can't be edited */
  isViewOnly: boolean;
};

const ignoreEdit = (): void => undefined;

/**
 * Gets the schedules of an account from the cloud.
 * Until they are here, this is the copy from the last visit, if there is one.
 */
export default function useCloudSchedules(
  account: SignedIn
): LoadingState<HookResult> {
  const state = useRawScheduleDataFromFirebase(account);
  const [saved] = useState(getSavedAccount);

  const cloudData =
    state.type === 'loaded' ? state.result.rawScheduleData : null;
  useEffect(() => {
    // Data in an older format is converted right away, and then ends up here
    if (cloudData?.version !== LATEST_SCHEDULE_DATA_VERSION) return;
    // An empty account gets sample courses, and those can only be added
    // to the real data. So show the loading screen for it, like before.
    if (isScheduleDataEmpty(cloudData)) forgetSavedAccount();
    else saveAccount(account, cloudData);
  }, [account, cloudData]);

  if (state.type === 'loaded') {
    return { type: 'loaded', result: { ...state.result, isViewOnly: false } };
  }
  if (state.type === 'loading' && saved?.account.id === account.id) {
    return {
      type: 'loaded',
      result: {
        rawScheduleData: saved.scheduleData,
        setRawScheduleData: ignoreEdit,
        isViewOnly: true,
      },
    };
  }
  return state;
}
