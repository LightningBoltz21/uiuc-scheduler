import { useState, useEffect } from 'react';

import { softError, ErrorWithFields } from '../../log';
import { LoadingState, NonEmptyArray, Term } from '../../types';
import { exponentialBackoff, isAxiosNetworkError } from '../../utils/misc';
import Cancellable from '../../utils/cancellable';
import { downloadJson, getSavedJson } from '../../utils/savedJson';
import { CRAWLER_BASE_URL } from '../../constants';

export const CRAWLER_INDEX_URL = `${CRAWLER_BASE_URL}/index.json`;

function sortTerms(terms: Term[]): Term[] {
  // Sort terms chronologically (latest first)
  // Winter terms (month 12) occur before spring of the same coded year,
  // so treat them as belonging to the previous year for sorting
  const getSortKey = (term: string): string => {
    const month = term.substring(4, 6);
    if (month === '12') {
      // Winter: 202612 -> 202512 for sorting (before spring 2026)
      const year = parseInt(term.substring(0, 4), 10) - 1;
      return `${year}12`;
    }
    return term;
  };

  return [...terms].sort((termA, termB) => {
    const keyA = getSortKey(termA.term);
    const keyB = getSortKey(termB.term);
    if (keyA < keyB) return 1; // Descending order (latest first)
    if (keyA > keyB) return -1;
    return 0;
  });
}

/**
 * Downloads the list of terms that the crawler has valid data for.
 * Repeatedly attempts to load in the case of errors,
 * and cancels itself once the parent context is unmounted.
 */
export default function useDownloadTerms(): LoadingState<NonEmptyArray<Term>> {
  const [state, setState] = useState<LoadingState<NonEmptyArray<Term>>>({
    type: 'loading',
  });

  // Fetch all terms via the crawler's self-hosted index
  useEffect(() => {
    const loadOperation = new Cancellable();
    async function load(): Promise<void> {
      // Show the terms from the last visit until the newest list is here
      const savedPromise = getSavedJson<{ terms: Term[] }>(CRAWLER_INDEX_URL);
      const savedResult = await loadOperation.perform(savedPromise);
      if (savedResult.cancelled) return;
      const savedTerms = sortTerms(savedResult.value?.data.terms ?? []);
      const hasSavedTerms = savedTerms.length > 0;
      const etag = hasSavedTerms ? savedResult.value?.etag ?? null : null;
      if (hasSavedTerms) {
        setState({
          type: 'loaded',
          result: savedTerms as NonEmptyArray<Term>,
        });
      }

      let attemptNumber = 1;
      while (!loadOperation.isCancelled) {
        try {
          const promise = downloadJson<{ terms: Term[] }>(
            CRAWLER_INDEX_URL,
            etag
          );
          const result = await loadOperation.perform(promise);
          if (result.cancelled) {
            return;
          }

          // The saved terms are the newest ones
          if (result.value === null) return;

          const newTerms = sortTerms(result.value.data.terms);

          // Ensure that there is at least 1 term before continuing
          if (newTerms.length === 0) {
            throw new ErrorWithFields({
              message: 'fetched list of terms is empty; cannot continue',
            });
          }

          if (JSON.stringify(newTerms) !== JSON.stringify(savedTerms)) {
            setState({
              type: 'loaded',
              result: newTerms as NonEmptyArray<Term>,
            });
          }

          return;
        } catch (err) {
          // Log the error if it's not a network error
          if (!isAxiosNetworkError(err)) {
            softError(
              new ErrorWithFields({
                message: 'error fetching list of terms',
                source: err,
                fields: {
                  url: CRAWLER_INDEX_URL,
                },
              })
            );
          }

          // Flag that an error has occurred,
          // unless the user can already continue with the saved terms
          if (!hasSavedTerms) {
            setState({
              type: 'error',
              error:
                err instanceof Error
                  ? err
                  : new ErrorWithFields({
                      message: 'an error occurred while fetching terms',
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

    load().catch(() => {
      // Unreachable
    });

    // Cancel the background load when this cleans up
    return (): void => {
      loadOperation.cancel();
    };
  }, [setState]);

  return state;
}
