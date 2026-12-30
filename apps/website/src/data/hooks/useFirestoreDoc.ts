import { castDraft, castImmutable, Immutable } from 'immer';
import isEqual from 'lodash/isEqual';
import { useCallback, useEffect, useRef, useState } from 'react';

import { SignedIn } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState, LoadingStateError } from '../../types';
import { db, firebase, isAuthEnabled } from '../firebase';
import getChanges, { Change } from '../getChanges';

type DocState<T> =
  | { type: 'loading' }
  | { type: 'nonExistant' }
  | { type: 'exists'; data: T };

export type SetDoc<T> = (next: ((current: T | null) => T | null) | T) => void;

/** Turns changes into the arguments of Firestore's `update` */
function getUpdateArguments(
  changes: Change[]
): [firebase.firestore.FieldPath, unknown, ...unknown[]] {
  const { FieldPath, FieldValue } = firebase.firestore;
  return changes.flatMap((change) => {
    const path = new FieldPath(...change.path);
    switch (change.type) {
      case 'delete':
        return [path, FieldValue.delete()];
      case 'add':
        return [path, FieldValue.arrayUnion(...change.items)];
      case 'remove':
        return [path, FieldValue.arrayRemove(...change.items)];
      default:
        return [path, change.value];
    }
  }) as [firebase.firestore.FieldPath, unknown, ...unknown[]];
}

/**
 * Keeps an account's document in a Firestore collection in sync:
 * it loads changes from other devices, and saves the changes made here.
 * @param collection - the collection, which has one document per account
 * @param getInitialData - gets the data for an account without a document
 * @param name - what the document holds, for error messages
 */
export default function useFirestoreDoc<T extends object>(
  account: SignedIn,
  collection: firebase.firestore.CollectionReference<T>,
  getInitialData: (accountId: string) => Immutable<T>,
  name: string
): LoadingState<{ data: Immutable<T>; setData: SetDoc<T> }> {
  const [state, setState] = useState<DocState<T>>({ type: 'loading' });
  // The newest data, including changes that React hasn't rendered yet.
  // Reading it from a `setState` callback isn't safe,
  // because React sometimes runs those later.
  const latestState = useRef(state);
  const updateState = useCallback((next: DocState<T>): void => {
    latestState.current = next;
    setState(next);
  }, []);
  const [permanentError, setPermanentError] =
    useState<LoadingStateError | null>(null);

  useEffect(() => {
    if (!isAuthEnabled) return undefined;

    const removeSnapshotListener = collection.doc(account.id).onSnapshot(
      {
        // Says when an answer from the cache is confirmed by the server
        includeMetadataChanges: true,
      },
      (doc) => {
        const data = doc.data();
        const { current } = latestState;
        if (data == null) {
          // Without a connection, Firebase says that there is no document,
          // because it isn't in the cache. Wait for the server's answer.
          if (doc.metadata.fromCache) return;
          updateState({ type: 'nonExistant' });
        } else if (
          // Firebase also reports our own changes back, as a new object.
          // Skip those, or the whole app would process each change twice.
          current.type !== 'exists' ||
          !isEqual(current.data, data)
        ) {
          updateState({ type: 'exists', data });
        }
      }
    );
    return (): void => removeSnapshotListener();
  }, [account.id, collection, updateState]);

  // Firebase keeps edits in memory until the server has them, which can take
  // a while without a connection. Closing the page before that loses them.
  const unsavedEdits = useRef(0);
  useEffect(() => {
    const askBeforeClosing = (e: BeforeUnloadEvent): void => {
      if (unsavedEdits.current === 0) return;
      e.preventDefault();
      // Chrome and Edge need this as well
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', askBeforeClosing);
    return (): void =>
      window.removeEventListener('beforeunload', askBeforeClosing);
  }, []);

  const setData = useCallback<SetDoc<T>>(
    (next) => {
      const { current } = latestState;
      // The setter is only passed on once there is a document
      if (current.type !== 'exists') return;
      const nextData = next instanceof Function ? next(current.data) : next;
      if (nextData === null) return;
      const changes = getChanges(current.data, nextData);
      // Some callers make an edit that turns out to change nothing
      if (changes.length === 0) return;

      // Eagerly set the data here as well.
      // It would be okay to wait until Firebase updates the state for us,
      // (which it will do, even before the network calls are made),
      // but this allows a window where state can react based on stale state.
      updateState({ type: 'exists', data: nextData });

      // Only save what changed. If this tab was asleep or offline, another
      // device could have changed the rest, and we may not know about it yet.
      unsavedEdits.current += 1;
      collection
        .doc(account.id)
        .update(...getUpdateArguments(changes))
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
        })
        .finally(() => {
          unsavedEdits.current -= 1;
        });
    },
    [account.id, collection, updateState]
  );

  // Create the document if the account doesn't have one yet
  useEffect(() => {
    if (!isAuthEnabled) return;

    if (state.type === 'nonExistant') {
      const initialData = getInitialData(account.id);

      // Start the transaction
      db.runTransaction(async (transaction) => {
        const currentDoc = await transaction.get(collection.doc(account.id));
        if (currentDoc.exists) return;
        transaction.set(
          collection.doc(account.id),
          castDraft(initialData) as T
        );
      }).catch((err) => {
        const error = new ErrorWithFields({
          message: `an error occurred while initializing account ${name}`,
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
  }, [account.id, collection, getInitialData, name, state.type]);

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

  if (state.type === 'loading' || state.type === 'nonExistant') {
    return { type: 'loading' };
  }

  return {
    type: 'loaded',
    result: { data: castImmutable(state.data), setData },
  };
}
