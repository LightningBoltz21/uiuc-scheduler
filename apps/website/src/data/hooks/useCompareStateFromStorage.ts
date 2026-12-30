import { useCallback } from 'react';

import useTabState from '../../hooks/useTabState';

export const COMPARE_STORAGE_KEY = 'compare-panel-state-compareValue';

type HookResult = {
  compare: boolean;
  pinned: string[];
  pinSelf: boolean;
  expanded: boolean;
  setCompareState: (
    newCompare: boolean | undefined,
    newPinned: string[] | undefined,
    newPinSelf: boolean | undefined,
    newExpanded: boolean | undefined
  ) => void;
};

/**
 * Gets the current UI state from local storage.
 * Do not call this function in a non-root component;
 * it should only be called once in a root component (i.e. <App>).
 * Moreover, unlike the local storage version of the app data,
 * this **does not** sync between tabs.
 * This is deliberate, as it allows opening up multiple tabs
 * with different schedules if desired,
 * but still have the app resume to the last viewed schedule when opened again.
 */
export default function useCompareStateFromStorage(
  pinDefault: string[]
): HookResult {
  const [compare, setCompare] = useTabState(COMPARE_STORAGE_KEY, false);
  const [pinned, setPinned] = useTabState(
    'compare-panel-state-pinnedSchedules',
    pinDefault
  );
  const [pinSelf, setPinSelf] = useTabState(
    'compare-panel-state-pinSelfValue',
    true
  );
  const [expanded, setExpanded] = useTabState(
    'compare-panel-state-expandedValue',
    true
  );

  const setCompareState = useCallback(
    (
      newCompare?: boolean,
      newPinnedSchedules?: string[],
      newPinSelf?: boolean,
      newExpanded?: boolean
    ) => {
      if (newCompare !== undefined) {
        setCompare(newCompare);
      }
      if (newPinnedSchedules !== undefined) {
        setPinned(newPinnedSchedules);
      }
      if (newPinSelf !== undefined) {
        setPinSelf(newPinSelf);
      }
      if (newExpanded !== undefined) {
        setExpanded(newExpanded);
      }
    },
    [setCompare, setPinned, setPinSelf, setExpanded]
  );

  return {
    compare,
    pinned,
    pinSelf,
    expanded,
    setCompareState,
  };
}
