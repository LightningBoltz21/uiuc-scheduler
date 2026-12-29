import produce, { Draft, Immutable } from 'immer';
import { useCallback } from 'react';

/**
 * Edits data in 1 of 2 ways:
 * 1. the draft is changed directly, and the function returns nothing
 * 2. the draft is left alone, and the function returns the new data
 */
export type Updater<T> = (
  applyDraft: (draft: Draft<T>) => void | Immutable<T>
) => void;

/**
 * Turns a state setter into a function that edits a draft of the state,
 * using Immer: https://immerjs.github.io/immer/produce/
 * The function stays the same for as long as the setter does.
 */
export default function useImmerUpdater<T>(
  setState: (next: (current: T) => T) => void
): Updater<T> {
  return useCallback(
    (applyDraft: (draft: Draft<T>) => void): void =>
      setState((current) => produce(current, applyDraft)),
    [setState]
  );
}
