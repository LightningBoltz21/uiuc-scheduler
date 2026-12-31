import { useEffect, useState, useRef } from 'react';

import { Oscar } from '../beans';
import { ErrorWithFields, softError } from '../../log';
import { CrawlerTermData, LoadingState, Term } from '../../types';
import {
  exponentialBackoff,
  isAxiosNetworkError,
  sleep,
} from '../../utils/misc';
import Cancellable from '../../utils/cancellable';
import { downloadJson, getSavedJson } from '../../utils/savedJson';
import waitUntilVisible from '../../utils/waitUntilVisible';
import { CRAWLER_BASE_URL } from '../../constants';
import { CRAWLER_INDEX_URL } from './useDownloadTerms';

const constructTermDataUrl = (term: string): string =>
  `${CRAWLER_BASE_URL}/${term}.json`;

// Number of minutes between re-downloads of the Course Explorer data
const REFRESH_INTERVAL_MIN = 15;

/**
 * Downloads the crawled data from Course Explorer that the crawler prepared
 * for the given term.
 * Repeatedly attempts to load in the case of errors,
 * and cancels any in-flight downloads if the parent context is unmounted
 * or the term is changed.
 * Once loaded, this also attempts to update the data every 15 minutes
 * in case the crawler has run again and there is updated data.
 * @param term - The term to fetch crawler data for
 */
export default function useDownloadOscarData(
  term: string
): LoadingState<Oscar> {
  const [state, setState] = useState<LoadingState<Oscar>>({
    type: 'loading',
  });

  // Keep a ref of the latest loaded Course Explorer data
  // to check if it is any newer than the current one.
  const loadedOscarRef = useRef<Oscar | null>(null);

  // Fetch the current term's crawler information
  useEffect(() => {
    const loadOperation = new Cancellable();
    const url = constructTermDataUrl(term);
    // Identifies the version of the data that is currently shown
    let etag: string | null = null;
    let hash: string | undefined;
    async function loadAndRefresh(): Promise<void> {
      // Show the data from the last visit until the newest data is here
      let isFirst = !(await loadSaved());
      while (!loadOperation.isCancelled) {
        // Load the Course Explorer data, showing errors only if this is the first time
        // it is being loaded (otherwise, just log errors
        // but don't disrupt the user). This is to prevent
        // a background refresh from showing an error screen
        // in the middle of a session.
        // `load` will return early if it is cancelled
        if (!(await isNewest())) await load({ initialLoad: isFirst });
        if (loadOperation.isCancelled) return;

        // Sleep for the refresh interval, and then until the tab is visible,
        // exiting early if cancelled
        const promise = sleep({
          amount_ms: REFRESH_INTERVAL_MIN * 60 * 1000,
        }).then(waitUntilVisible);
        const result = await loadOperation.perform(promise);
        if (result.cancelled) {
          return;
        }

        isFirst = false;
      }
    }

    /** Returns whether there was any saved data */
    async function loadSaved(): Promise<boolean> {
      const promise = getSavedJson<CrawlerTermData>(url);
      const result = await loadOperation.perform(promise);
      if (result.cancelled || result.value === null) return false;
      try {
        const oscar = new Oscar(result.value.data, term);
        setState({ type: 'loaded', result: oscar });
        loadedOscarRef.current = oscar;
        etag = result.value.etag;
        hash = result.value.data.hash;
        return true;
      } catch {
        // An older version of the website could have used another format
        return false;
      }
    }

    /**
     * Whether the data that we have is still the newest, going by the list of
     * terms. That's a tiny file. Asking for the data itself sends all of it
     * again after each deploy of the website, because that changes the ETag.
     */
    async function isNewest(): Promise<boolean> {
      if (hash === undefined) return false;
      try {
        const index = await downloadJson<{ terms: Term[] }>(
          CRAWLER_INDEX_URL,
          null
        );
        const newest = index?.data.terms.find((item) => item.term === term);
        return newest?.hash === hash;
      } catch {
        // `load` keeps trying until there is a connection
        return false;
      }
    }

    async function load({
      initialLoad,
    }: {
      initialLoad: boolean;
    }): Promise<void> {
      if (initialLoad) {
        // The user can switch to another term and back before it has loaded.
        // The data for this term is then still here, so show it again.
        if (loadedOscarRef.current?.term === term) {
          setState({
            type: 'loaded',
            result: loadedOscarRef.current,
          });
          return;
        }

        setState({
          type: 'loading',
        });
      }

      let attemptNumber = 1;
      while (!loadOperation.isCancelled) {
        try {
          const promise = downloadJson<CrawlerTermData>(url, etag);
          const result = await loadOperation.perform(promise);
          if (result.cancelled) {
            return;
          }

          // We already have the newest data
          if (result.value === null) return;
          const json = result.value.data;
          etag = result.value.etag;
          hash = json.hash;

          // If the data is the same as the currently loaded data,
          // skip loading it
          if (
            loadedOscarRef.current?.term === term &&
            new Date(json.updatedAt).getTime() ===
              loadedOscarRef.current.updatedAt.getTime()
          ) {
            // Skip this update
            return;
          }

          const oscar = new Oscar(json, term);
          setState({
            type: 'loaded',
            result: oscar,
          });
          loadedOscarRef.current = oscar;

          return;
        } catch (err) {
          // Log the error if it's not a network error
          if (!isAxiosNetworkError(err)) {
            // The data could be broken, so don't count it as something we have
            etag = null;
            hash = undefined;
            softError(
              new ErrorWithFields({
                message: 'error fetching crawler data',
                source: err,
                fields: {
                  term,
                  url,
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
                      message: 'an error occurred while fetching crawler data',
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

    loadAndRefresh().catch((err) => {
      softError(
        new ErrorWithFields({
          message: 'error loading and refreshing Course Explorer data',
          source: err,
          fields: {
            term,
            url,
          },
        })
      );
    });

    // Cancel the background load when this cleans up
    return (): void => {
      loadOperation.cancel();
    };
  }, [term, setState]);

  // If we are about to start a new background load
  // after the term changed, then don't return loaded Course Explorer data
  if (state.type === 'loaded' && state.result.term !== term) {
    return { type: 'loading' };
  }

  return state;
}
