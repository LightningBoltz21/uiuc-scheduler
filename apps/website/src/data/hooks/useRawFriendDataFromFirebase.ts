import { Immutable, castImmutable, castDraft } from 'immer';
import isEqual from 'lodash/isEqual';
import { useCallback, useEffect, useRef, useState } from 'react';

import { SignedIn } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import {
  LoadingState,
  LoadingStateCustom,
  LoadingStateError,
} from '../../types';
import { db, isAuthEnabled, friendsCollection } from '../firebase';
import { FriendData, defaultFriendData } from '../types';

type HookResult = {
  rawFriendData: Immutable<FriendData>;
  setFriendData: (
    next: ((current: FriendData | null) => FriendData | null) | FriendData
  ) => void;
};

type FriendDataState = Loading | NonExistant | FriendDataExists;

type Loading = {
  type: 'loading';
};
type NonExistant = {
  type: 'nonExistant';
};

type FriendDataExists = {
  type: 'exists';
  data: FriendData;
};

/**
 * Gets the current schedule data from Firebase.
 * Do not call this function in a non-root component;
 * it should only be called once in a root component (i.e. <App>).
 */
export default function useRawFriendDataFromFirebase(
  account: SignedIn
): LoadingState<HookResult> {
  const [friendData, setFriendData] = useState<FriendDataState>({
    type: 'loading',
  });
  // The newest data, including changes that React hasn't rendered yet.
  // Reading it from a `setFriendData` callback isn't safe,
  // because React sometimes runs those later.
  const latestFriendData = useRef(friendData);
  const updateFriendData = useCallback((next: FriendDataState): void => {
    latestFriendData.current = next;
    setFriendData(next);
  }, []);

  const [permanentError, setPermanentError] = useState<
    LoadingStateError | LoadingStateCustom | null
  >(null);
  useEffect(() => {
    if (!isAuthEnabled) return undefined;

    const removeFriendsSnapshotListener = friendsCollection
      .doc(account.id)
      .onSnapshot(
        {
          // Ignore metadata changes
          includeMetadataChanges: false,
        },
        (doc) => {
          const data = doc.data();
          const { current } = latestFriendData;
          if (data == null) {
            updateFriendData({ type: 'nonExistant' });
          } else if (
            // Firebase also reports our own changes back, as a new object.
            // Skip those, or the whole app would process each change twice.
            current.type !== 'exists' ||
            !isEqual(current.data, data)
          ) {
            updateFriendData({ type: 'exists', data });
          }
        }
      );
    return (): void => {
      removeFriendsSnapshotListener();
    };
  }, [account.id, updateFriendData]);

  const setFriendDataPersistent = useCallback(
    (
      next: ((current: FriendData | null) => FriendData | null) | FriendData
    ): void => {
      const { current } = latestFriendData;
      const currentFriendData = current.type === 'exists' ? current.data : null;
      const nextFriendData =
        typeof next === 'function' ? next(currentFriendData) : next;
      // Some callers make an edit that turns out to change nothing
      if (nextFriendData === null || nextFriendData === currentFriendData)
        return;

      // Eagerly set the friend data here as well.
      // It would be okay to wait until Firebase updates the state for us,
      // (which it will do, even before the network calls are made),
      // but this allows a window where state can react based on stale state.
      updateFriendData({ type: 'exists', data: nextFriendData });

      friendsCollection
        .doc(account.id)
        .set(nextFriendData)
        .catch((err) => {
          softError(
            new ErrorWithFields({
              message: 'error when updating remote document',
              source: err,
              fields: {
                accountId: account.id,
              },
            })
          );
        });
    },
    [account.id, updateFriendData]
  );

  // Perform a transaction if the type is non-existent,
  // trying to pull existing data from local storage
  // and storing it in Firebase.
  // This serves to provide the initial account data.
  useEffect(() => {
    if (!isAuthEnabled) return;

    if (friendData.type === 'nonExistant') {
      // Imperatively get the latest migrated data
      const currentFriendData: Immutable<FriendData> = defaultFriendData;

      // Start the transaction
      db.runTransaction(async (transaction) => {
        const currentDoc = await transaction.get(
          friendsCollection.doc(account.id)
        );
        if (currentDoc.exists) return;
        transaction.set(
          friendsCollection.doc(account.id),
          castDraft(currentFriendData)
        );
      }).catch((err) => {
        // Send the error to Sentry
        const error = new ErrorWithFields({
          message: 'an error occurred while initializing account friend data',
          source: err,
          fields: {
            account: account.id,
          },
        });
        softError(error);

        // Report the error to the user
        setPermanentError({
          type: 'error',
          error,
          stillLoading: false,
          overview: String(err),
        });
      });
    }
  }, [account.id, friendData.type]);

  // If this hook is running and auth is not enabled,
  // then something is wrong with the state.
  // Show an error.
  if (!isAuthEnabled) {
    return {
      type: 'error',
      error: new ErrorWithFields({
        message: 'cannot obtain data from firebase: authentication is disabled',
      }),
      stillLoading: false,
      overview: 'authentication is not enabled',
    };
  }

  if (permanentError !== null) {
    return permanentError;
  }

  if (friendData.type === 'loading' || friendData.type === 'nonExistant') {
    return { type: 'loading' };
  }

  return {
    type: 'loaded',
    result: {
      rawFriendData: castImmutable(friendData.data),
      setFriendData: setFriendDataPersistent,
    },
  };
}
