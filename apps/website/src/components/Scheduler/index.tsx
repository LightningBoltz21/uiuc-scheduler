import React, { useCallback, useContext, useMemo, useState } from 'react';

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
import InvitationAcceptModal from '../InvitationAcceptModal/InvitationAcceptModal';

/**
 * Wraps around the root top-level component of the Scheduler tab
 */
export default function Scheduler(): React.ReactElement {
  const mobile = !useScreenWidth(DESKTOP_BREAKPOINT);

  // Store the current set of CRNs that are shown on the Calendar overlay
  const [overlayCrns, setOverlayCrns] = useState<string[]>([]);

  // Control second-level navigation between panes on mobile
  const [tabIndex, setTabIndex] = useState<number>(0);

  // Memoize the CRN overlay set's context value so it is stable
  const overlayContextValue = useMemo<OverlayCrnsContextValue>(
    () => [null, setOverlayCrns],
    [setOverlayCrns]
  );

  const [{ currentVersion }] = useContext(ScheduleContext);

  const { compare, pinned, pinSelf, expanded, setCompareState } =
    useCompareStateFromStorage([currentVersion]);
  const [overlaySchedules, setOverlaySchedules] = useState<string[]>([]);
  const [shareBackRemount, setShareBackRemount] = useState(0);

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

  // `overlayCrns` changes each time the mouse moves to another section, but
  // only the calendar uses it. Reusing these elements means that the rest
  // doesn't re-render.
  const courseContainer = useMemo(() => <CourseContainer />, []);
  const combinationContainer = useMemo(() => <CombinationContainer />, []);
  const comparisonPanel = useMemo(
    () => (
      <ComparisonPanel
        handleCompareSchedules={handleCompareSchedules}
        pinnedSchedules={pinned}
        compare={compare}
        expanded={expanded}
        shareBackRemount={shareBackRemount}
      />
    ),
    [handleCompareSchedules, pinned, compare, expanded, shareBackRemount]
  );
  // Not in the comparison panel, because phones don't show that
  const invitationAcceptModal = useMemo(
    () => (
      <InvitationAcceptModal
        onClose={(): void => {
          if (!mobile) setCompareState(true, undefined, undefined, true);
        }}
        setShareBackRemount={setShareBackRemount}
      />
    ),
    [mobile, setCompareState]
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
          {(!mobile || tabIndex === 0) && courseContainer}
          {mobile && tabIndex === 1 && combinationContainer}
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
          {!mobile && comparisonPanel}
        </div>
        {invitationAcceptModal}
      </OverlayCrnsContext.Provider>
    </>
  );
}
