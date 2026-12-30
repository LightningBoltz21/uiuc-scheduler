import { useEffect, useState } from 'react';

import { AccountContextValue, SignedIn } from '../../contexts/account';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState } from '../../types';
import { firebase } from '../firebase';
import { forgetSavedAccount, getSavedAccount } from '../savedAccount';
import useFirebaseAuth from './useFirebaseAuth';

function getSavedSignedIn(): SignedIn | null {
  const saved = getSavedAccount();
  if (saved === null) return null;
  return {
    type: 'signedIn',
    ...saved.account,
    getToken: () =>
      Promise.reject(new ErrorWithFields({ message: 'still signing in' })),
    // Firebase does this once it's done signing in
    signOut: (): void => {
      firebase
        .auth()
        .signOut()
        .then(() => localStorage.clear())
        .catch((err) => {
          softError(
            new ErrorWithFields({
              message: 'signing out while still signing in failed',
              source: err,
            })
          );
        });
    },
  };
}

/**
 * Gets the account that is signed in.
 * Firebase only knows this after asking its server, so until then,
 * this is the account that was used last time in this browser.
 */
export default function useAccount(): LoadingState<AccountContextValue> {
  const state = useFirebaseAuth();
  const [savedSignedIn] = useState(getSavedSignedIn);

  const isSignedOut =
    state.type === 'loaded' && state.result.type === 'signedOut';
  useEffect(() => {
    // This also covers accounts that were signed out from another device
    if (isSignedOut) forgetSavedAccount();
  }, [isSignedOut]);

  if (state.type === 'loading' && savedSignedIn !== null) {
    return { type: 'loaded', result: savedSignedIn };
  }
  return state;
}
