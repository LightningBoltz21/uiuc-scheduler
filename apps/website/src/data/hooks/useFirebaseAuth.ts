import { useEffect, useRef, useState } from 'react';

import { AccountContextValue } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState } from '../../types';
import { sleep } from '../../utils/misc';
import { db, firebase, isAuthEnabled } from '../firebase';
import { isMarkedAsGuest, markGuest } from '../guestMark';

// How long signing out waits for the last edits. That's enough on slow
// connections, and without one, there is no point in waiting longer.
const SAVE_TIMEOUT_MS = 3000;

/** Waits until the cloud has all edits, or returns `false` if it takes long */
async function waitUntilSaved(): Promise<boolean> {
  try {
    return await Promise.race([
      db.waitForPendingWrites().then(() => true),
      sleep({ amount_ms: SAVE_TIMEOUT_MS }).then(() => false),
    ]);
  } catch {
    // Firestore isn't there yet, so there can't be any edits either
    return true;
  }
}

async function signOut(): Promise<void> {
  // Firebase drops edits that aren't saved yet
  const canSignOut =
    (await waitUntilSaved()) ||
    window.confirm(
      "Your last changes aren't saved yet. Check your internet connection. " +
        'Do you want to sign out and lose them?'
    );
  if (!canSignOut) return;
  await firebase.auth().signOut();
  // don't want to share localStorage between accounts
  localStorage.clear();
}

export default function useFirebaseAuth(): LoadingState<AccountContextValue> {
  const [accountState, setAccountState] = useState<AccountContextValue | null>(
    null
  );
  const wasSignedOut = useRef(false);

  // Listen to the Firebase Auth state and set the local state.
  useEffect(() => {
    if (!isAuthEnabled) return undefined;

    const unregisterAuthObserver = firebase
      .auth()
      .onAuthStateChanged((user) => {
        if (user === null) {
          wasSignedOut.current = true;
          markGuest();
          setAccountState({ type: 'signedOut' });
        } else {
          let provider: string | null = null;
          if (user.providerData != null) {
            const firstProviderData = user.providerData[0];
            if (firstProviderData != null) {
              provider = firstProviderData.providerId;
            }
          }
          setAccountState({
            type: 'signedIn',
            name: user.displayName,
            email: user.email,
            id: user.uid,
            hasJustSignedIn: wasSignedOut.current || isMarkedAsGuest(),
            getToken: (): Promise<string> => {
              const { currentUser } = firebase.auth();
              if (!currentUser) {
                return Promise.reject(
                  new ErrorWithFields({
                    message: 'firebase.auth().currentUser is null',
                  })
                );
              }
              return currentUser.getIdToken();
            },
            provider,
            signOut: () => {
              signOut().catch((err) => {
                softError(
                  new ErrorWithFields({
                    message: 'signing out failed',
                    source: err,
                  })
                );
              });
            },
          });
        }
      });
    return (): void => unregisterAuthObserver(); // Make sure we un-register Firebase observers when the component unmounts.
  }, []);

  if (!isAuthEnabled) {
    return {
      type: 'loaded',
      result: {
        type: 'signedOut',
      },
    };
  }

  if (accountState === null) {
    return { type: 'loading' };
  }

  return { type: 'loaded', result: accountState };
}
