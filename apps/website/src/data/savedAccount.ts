import { Immutable } from 'immer';

import { SignedIn } from '../contexts/account';
import { AnyScheduleData } from './types';

// The schedules of signed-in users are in the cloud, and connecting to it
// takes many steps, one after another. On a slow connection, that's 7 seconds
// or more. This is a copy of the last account that was used in this browser,
// so that people can already look at their schedules in the meantime.
//
// It is only for looking at. Editing an old copy could undo changes
// that were made on another device.

// Signing out clears local storage, which includes this
export const SAVED_ACCOUNT_LOCAL_STORAGE_KEY = 'saved-account';

export type SavedAccount = {
  account: Pick<SignedIn, 'id' | 'name' | 'email' | 'provider'>;
  scheduleData: Immutable<AnyScheduleData>;
};

export function getSavedAccount(): SavedAccount | null {
  try {
    const json = window.localStorage.getItem(SAVED_ACCOUNT_LOCAL_STORAGE_KEY);
    if (json === null) return null;
    const saved = JSON.parse(json) as Partial<SavedAccount> | null;
    if (typeof saved?.account?.id !== 'string') return null;
    if (typeof saved.scheduleData?.terms !== 'object') return null;
    return saved as SavedAccount;
  } catch {
    return null;
  }
}

export function forgetSavedAccount(): void {
  try {
    window.localStorage.removeItem(SAVED_ACCOUNT_LOCAL_STORAGE_KEY);
  } catch {
    // Local storage is blocked, so there is nothing to forget either
  }
}

export function saveAccount(
  { id, name, email, provider }: SignedIn,
  scheduleData: Immutable<AnyScheduleData>
): void {
  const saved: SavedAccount = {
    account: { id, name, email, provider },
    scheduleData,
  };
  try {
    window.localStorage.setItem(
      SAVED_ACCOUNT_LOCAL_STORAGE_KEY,
      JSON.stringify(saved)
    );
  } catch {
    // It doesn't fit. Showing nothing is better than showing an older copy.
    forgetSavedAccount();
  }
}
