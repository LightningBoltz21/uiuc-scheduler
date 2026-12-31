import axios, { AxiosPromise } from 'axios';
import { useState, useRef } from 'react';
import { Immutable } from 'immer';
import isEqual from 'lodash/isEqual';
import useLocalStorageState from 'use-local-storage-state';

import { auth } from '../firebase';
import useRateLimiter from '../../hooks/useRateLimiter';
import useWaitUntil from '../../hooks/useWaitUntil';
import { ErrorWithFields, softError } from '../../log';
import { LoadingState } from '../../types';
import {
  exponentialBackoff,
  isAxiosNetworkError,
  sleep,
} from '../../utils/misc';
import Cancellable from '../../utils/cancellable';
import waitUntilVisible from '../../utils/waitUntilVisible';
import { CLOUD_FUNCTION_BASE_URL } from '../../constants';
import { FriendIds, RawFriendScheduleData } from '../types';
import useDeepCompareEffect from '../../hooks/useDeepCompareEffect';
import { COMPARE_STORAGE_KEY } from './useCompareStateFromStorage';

interface HookResult {
  friendScheduleData: RawFriendScheduleData;
  term: string;
}

const url = `${CLOUD_FUNCTION_BASE_URL}/fetchFriendSchedules`;

export const RATE_LIMITER_BUCKET_STORAGE_KEY =
  process.env.NODE_ENV === 'production' && !process.env['REACT_APP_PREVIEW']
    ? 'rate-limiter-bucket'
    : 'rate-limiter-bucket-dev';
const RATE_LIMITER_CAPACITY = 10;
const RATE_LIMITER_INTERVAL_SEC = 10;

// Number of minutes between re-fetches of the friend schedules
const REFRESH_INTERVAL_MIN = 5;

/**
 * Fetches the schedules of friends that have been shared with the user
 * for the given term.
 * Repeatedly attempts to load in the case of errors,
 * and cancels any in-flight downloads if the parent context is unmounted
 * or the term is changed.
 * Once loaded, this also attempts to update the data every 5 minutes
 * in case the friends' schedules have been updated,
 * but only while the user is comparing schedules.
 */
export default function useRawFriendScheduleDataFromFirebaseFunction({
  currentTerm,
  termFriendData,
}: {
  currentTerm: string;
  termFriendData: Immutable<FriendIds>;
}): LoadingState<HookResult> {
  const [state, setState] = useState<LoadingState<HookResult>>({
    type: 'loading',
  });

  const { hasReachedLimit, refreshBucket, decrementBucketCount } =
    useRateLimiter(
      RATE_LIMITER_BUCKET_STORAGE_KEY,
      RATE_LIMITER_CAPACITY,
      RATE_LIMITER_INTERVAL_SEC
    );

  // Friends' schedules are only shown while comparing schedules is turned on
  const [isComparing] = useLocalStorageState<boolean>(COMPARE_STORAGE_KEY, {
    defaultValue: false,
    storageSync: false,
  });
  const waitUntilComparing = useWaitUntil(isComparing);

  // Keep a ref of the latest loaded schedules
  // to check if it is any newer than the current one.
  const loadedFriendScheduleRef = useRef<HookResult | null>(null);

  // Fetch the current term's friend schedules information
  useDeepCompareEffect(() => {
    if (Object.keys(termFriendData).length === 0) {
      const res = {
        friendScheduleData: {},
        term: currentTerm,
      };
      loadedFriendScheduleRef.current = res;
      return setState({
        type: 'loaded',
        result: res,
      });
    }
    const loadOperation = new Cancellable();

    async function loadAndRefresh(): Promise<void> {
      let isFirst = true;
      while (!loadOperation.isCancelled) {
        // Load the friend schedules, showing errors only if this is the
        // first time it is being loaded (otherwise, just log errors
        // but don't disrupt the user). This is to prevent
        // a background refresh from showing an error screen
        // in the middle of a session.
        // `load` will return early if it is cancelled
        await load({ initialLoad: isFirst });
        if (loadOperation.isCancelled) return;

        // Sleep for the refresh interval, and then until the user can see the
        // schedules, exiting early if cancelled
        const promise = sleep({
          amount_ms: REFRESH_INTERVAL_MIN * 60 * 1000,
        })
          .then(waitUntilComparing)
          .then(waitUntilVisible);
        const result = await loadOperation.perform(promise);
        if (result.cancelled) {
          return;
        }

        isFirst = false;
      }
    }

    async function load({
      initialLoad,
    }: {
      initialLoad: boolean;
    }): Promise<void> {
      if (initialLoad) {
        setState({
          type: 'loading',
        });
      }

      let attemptNumber = 1;
      while (!loadOperation.isCancelled) {
        try {
          const requestData = JSON.stringify({
            IDToken: await auth.currentUser?.getIdToken(),
            friends: termFriendData,
            term: currentTerm,
          });
          /* eslint-disable max-len */
          // This request should be made with content type is application/x-www-form-urlencoded.
          // This is done to prevent a pre-flight CORS request made to the firebase function.
          // Refer: https://github.com/64json/gt-scheduler/pull/187#issuecomment-1496439246
          /* eslint-enable max-len */
          const promise = axios({
            method: 'POST',
            url,
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            data: `data=${requestData}`,
          }) as AxiosPromise<RawFriendScheduleData>;
          const result = await loadOperation.perform(promise);
          if (result.cancelled) {
            return;
          }

          const json = result.value.data;

          // If a refresh gets the same data as the currently loaded data,
          // skip loading it, so that nothing is drawn again
          if (
            !initialLoad &&
            loadedFriendScheduleRef.current !== null &&
            loadedFriendScheduleRef.current.term === currentTerm &&
            isEqual(loadedFriendScheduleRef.current.friendScheduleData, json)
          ) {
            // Skip this update
            return;
          }

          const res = {
            friendScheduleData: json,
            term: currentTerm,
          };

          setState({
            type: 'loaded',
            result: res,
          });
          loadedFriendScheduleRef.current = res;

          return;
        } catch (err) {
          // Log the error if it's not a network error
          if (!isAxiosNetworkError(err)) {
            softError(
              new ErrorWithFields({
                message: 'error fetching friend schedules',
                source: err,
                fields: {
                  url,
                  term: currentTerm,
                  termFriendData,
                },
              })
            );
          }

          if (initialLoad) {
            // Flag that an error has occurred
            setState({
              type: 'error',
              error:
                err instanceof Error
                  ? err
                  : new ErrorWithFields({
                      message:
                        'an error occurred while fetching friend schedules',
                      source: err,
                    }),
              stillLoading: true,
              overview: String(err),
            });
          }
        }

        // Sleep for an exponential backoff between each retry
        await exponentialBackoff(attemptNumber);
        attemptNumber += 1;
      }
    }

    refreshBucket();
    if (hasReachedLimit) {
      const err = new ErrorWithFields({
        message: 'error loading and refreshing friend schedules',
        source: new Error('Exceeded rate limit'),
        fields: {
          url,
          term: currentTerm,
          termFriendData,
          hasReachedLimit,
        },
      });
      softError(err);
      setState({
        type: 'error',
        error: err,
        stillLoading: false,
        overview: String(err),
      });
    } else {
      decrementBucketCount();
      loadAndRefresh().catch((err) => {
        softError(
          new ErrorWithFields({
            message: 'error loading and refreshing friend schedules',
            source: err,
            fields: {
              url,
              term: currentTerm,
              termFriendData,
              hasReachedLimit,
            },
          })
        );
      });
    }

    // Cancel the background load when this cleans up
    return (): void => {
      loadOperation.cancel();
    };
  }, [
    currentTerm,
    termFriendData,
    setState,
    hasReachedLimit,
    refreshBucket,
    decrementBucketCount,
    waitUntilComparing,
  ]);

  // If we are about to start a new background load
  // after the term changed, then don't return the already fetched
  // friend schedules
  if (state.type === 'loaded' && state.result.term !== currentTerm) {
    return { type: 'loading' };
  }

  return state;
}
