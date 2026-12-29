import { Immutable } from 'immer';

import { SignedIn } from '../../contexts/account';
import { LoadingState } from '../../types';
import { friendsCollection } from '../firebase';
import { defaultFriendData, FriendData } from '../types';
import useFirestoreDoc, { SetDoc } from './useFirestoreDoc';

type HookResult = {
  rawFriendData: Immutable<FriendData>;
  setFriendData: SetDoc<FriendData>;
};

const getDefaultFriendData = (): Immutable<FriendData> => defaultFriendData;

/**
 * Gets the current friend data from Firebase.
 * Do not call this function in a non-root component;
 * it should only be called once in a root component (i.e. <App>).
 */
export default function useRawFriendDataFromFirebase(
  account: SignedIn
): LoadingState<HookResult> {
  const state = useFirestoreDoc<FriendData>(
    account,
    friendsCollection,
    getDefaultFriendData,
    'friend data'
  );
  if (state.type !== 'loaded') return state;

  const { data, setData } = state.result;
  return {
    type: 'loaded',
    result: { rawFriendData: data, setFriendData: setData },
  };
}
