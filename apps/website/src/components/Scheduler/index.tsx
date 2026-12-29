import React, {
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

import { classes } from '../../utils/misc';
import {
  Button,
  Calendar,
  CombinationContainer,
  ComparisonPanel,
  CourseContainer,
} from '..';
import {
  OverlayCrnsContext,
  OverlayCrnsContextValue,
  ScheduleContext,
} from '../../contexts';
import { DESKTOP_BREAKPOINT } from '../../constants';
import useCompareStateFromStorage from '../../data/hooks/useCompareStateFromStorage';
import useScreenWidth from '../../hooks/useScreenWidth';

// Hovering over a section or a combination only changes the calendar,
// so don't re-render the rest of the page along with it
const MemoizedCourseContainer = React.memo(CourseContainer);
const MemoizedCombinationContainer = React.memo(CombinationContainer);
const MemoizedComparisonPanel = React.memo(ComparisonPanel);

/**
 * Wraps around the root top-level component of the Scheduler tab
 */
export default function Scheduler(): React.ReactElement {
  const mobile = !useScreenWidth(DESKTOP_BREAKPOINT);

  // Store the current set of CRNs that are shown on the Calendar overlay
  const [overlayCrns, setOverlayCrns] = useState<string[]>([]);

  // Control second-level navigation between panes on mobile
  const [tabIndex, setTabIndex] = useState<number>(0);

  const overlayCrnsRef = useRef(overlayCrns);
  overlayCrnsRef.current = overlayCrns;

  // Memoize the CRN overlay set's context value so it is stable
  const overlayContextValue = useMemo<OverlayCrnsContextValue>(
    () => [(): string[] => overlayCrnsRef.current, setOverlayCrns],
    [setOverlayCrns]
  );

  const [{ currentVersion }] = useContext(ScheduleContext);

  const { compare, pinned, pinSelf, expanded, setCompareState } =
    useCompareStateFromStorage({ pinDefault: [currentVersion] });
  const [overlaySchedules, setOverlaySchedules] = useState<string[]>([]);

  const handleCompareSchedules = useCallback(
    (
      newCompare?: boolean,
      newPinnedSchedules?: string[],
      newPinSelf?: boolean,
      newExpanded?: boolean,
      newOverlaySchedules?: string[]
    ) => {
      setCompareState(newCompare, newPinnedSchedules, newPinSelf, newExpanded);
      if (newOverlaySchedules !== undefined) {
        setOverlaySchedules(newOverlaySchedules);
      }
    },
    [setCompareState, setOverlaySchedules]
  );

  return (
    <>
      {mobile && (
        <div className="tab-container">
          {['Courses', 'Combinations', 'Calendar'].map((tabTitle, i) => (
            <Button
              key={tabTitle}
              className={classes('tab', tabIndex === i && 'active')}
              onClick={(): void => setTabIndex(i)}
            >
              {tabTitle}
            </Button>
          ))}
        </div>
      )}
      <OverlayCrnsContext.Provider value={overlayContextValue}>
        <div className="main">
          {(!mobile || tabIndex === 0) && <MemoizedCourseContainer />}
          {mobile && tabIndex === 1 && <MemoizedCombinationContainer />}
          {(!mobile || tabIndex === 2) && (
            <div className="calendar-container">
              <Calendar
                className="calendar"
                overlayCrns={overlayCrns}
                compare={compare}
                pinnedFriendSchedules={pinned}
                pinSelf={!compare || pinSelf}
                overlayFriendSchedules={overlaySchedules}
              />
            </div>
          )}
          {(!mobile || tabIndex === 3) && (
            <MemoizedComparisonPanel
              handleCompareSchedules={handleCompareSchedules}
              pinnedSchedules={pinned}
              compare={compare}
              expanded={expanded}
            />
          )}
        </div>
      </OverlayCrnsContext.Provider>
    </>
  );
}
