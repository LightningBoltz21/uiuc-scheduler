import { SetStateAction, useCallback, useRef, useState } from 'react';
import useLocalStorageState from 'use-local-storage-state';

/**
 * Like `useState`, but it starts with what was saved last in this browser.
 * What other tabs save later doesn't change this tab.
 *
 * `useLocalStorageState` can't do that on its own. With `storageSync: false`,
 * it doesn't listen to other tabs, but it still reads the storage again each
 * time the component renders.
 */
export default function useTabState<T>(
  key: string,
  defaultValue: T
): [T, (next: SetStateAction<T>) => void] {
  const [saved, save] = useLocalStorageState<T>(key, {
    defaultValue,
    storageSync: false,
  });
  const [value, setValue] = useState(saved);
  // Updates can follow each other before the next render
  const latest = useRef(saved);

  const updateValue = useCallback(
    (next: SetStateAction<T>): void => {
      latest.current = next instanceof Function ? next(latest.current) : next;
      setValue(latest.current);
      save(latest.current);
    },
    [save]
  );

  return [value, updateValue];
}
