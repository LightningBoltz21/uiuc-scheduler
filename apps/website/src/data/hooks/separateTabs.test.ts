import { act, renderHook, RenderHookResult } from '@testing-library/react';

import useCompareStateFromStorage, {
  COMPARE_STORAGE_KEY,
} from './useCompareStateFromStorage';
import useUIStateFromStorage, {
  UI_STATE_LOCAL_STORAGE_KEY,
} from './useUIStateFromStorage';

const SPRING = '202702';
const FALL = '202608';

const save = (key: string, value: unknown): void =>
  localStorage.setItem(key, JSON.stringify(value));

const makeUIState = (term: string, version: string): unknown => ({
  currentTerm: term,
  versionStates: { [term]: { currentVersion: version } },
});

type ViewState = {
  ui: ReturnType<typeof useUIStateFromStorage>;
  compare: ReturnType<typeof useCompareStateFromStorage>;
};

/** Each tab has its own copy of the page, but they share the storage */
const openTab = (): RenderHookResult<ViewState, unknown> =>
  renderHook(() => ({
    ui: useUIStateFromStorage(),
    compare: useCompareStateFromStorage(['mine']),
  }));

describe('two tabs with different schedules', () => {
  beforeEach(() => {
    localStorage.clear();
    save(UI_STATE_LOCAL_STORAGE_KEY, makeUIState(SPRING, 'plan-a'));
  });

  it('stays on its schedule when another tab opens a different one', () => {
    const { result, rerender } = openTab();
    save(UI_STATE_LOCAL_STORAGE_KEY, makeUIState(FALL, 'plan-b'));
    rerender();
    expect(result.current.ui.currentTerm).toBe(SPRING);
    expect(result.current.ui.currentVersion).toBe('plan-a');
  });

  it("doesn't start comparing when another tab does", () => {
    const { result, rerender } = openTab();
    save(COMPARE_STORAGE_KEY, true);
    save('compare-panel-state-pinnedSchedules', ['theirs']);
    rerender();
    expect(result.current.compare).toMatchObject({
      compare: false,
      pinned: ['mine'],
    });
  });

  it('opens a new tab with what was chosen last', () => {
    const { result } = openTab();
    act(() => {
      // The version is of the new term, although it hasn't rendered yet
      result.current.ui.setTerm(FALL);
      result.current.ui.setVersion('plan-c');
      result.current.compare.setCompareState(true, ['theirs'], false, false);
    });

    [result, openTab().result].forEach(({ current }) => {
      expect(current.ui.currentTerm).toBe(FALL);
      expect(current.ui.currentVersion).toBe('plan-c');
      expect(current.compare).toMatchObject({
        compare: true,
        pinned: ['theirs'],
        pinSelf: false,
        expanded: false,
      });
    });
  });
});
