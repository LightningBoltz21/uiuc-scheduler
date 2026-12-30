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
  AccountContext,
  FriendContext,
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

  const [{ allVersionNames, currentVersion }] = useContext(ScheduleContext);
  const [{ friends }] = useContext(FriendContext);
  const { type: accountType } = useContext(AccountContext);

  const {
    compare: savedCompare,
    pinned,
    pinSelf,
    expanded,
    setCompareState: saveCompareState,
  } = useCompareStateFromStorage([currentVersion]);
  // It can still be on from before, or because of an invite link. But without
  // an account or on a narrow screen, there is no way to turn it off again.
  const compare = savedCompare && accountType === 'signedIn' && !mobile;
  const setCompareState = useCallback<typeof saveCompareState>(
    (newCompare, newPinned, newPinSelf, newExpanded) => {
      // The schedules that were chosen last time can be from another term or
      // account. Then start with the current one instead of an empty calendar.
      const isShown = (id: string): boolean =>
        allVersionNames.some((version) => version.id === id) ||
        Object.values(friends).some(({ versions }) => id in versions);
      const showsNothing = newCompare && !compare && !pinned.some(isShown);
      saveCompareState(
        newCompare,
        newPinned ?? (showsNothing ? [...pinned, currentVersion] : undefined),
        newPinSelf,
        newExpanded
      );
    },
    [
      saveCompareState,
      compare,
      pinned,
      allVersionNames,
      currentVersion,
      friends,
    ]
  );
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
        onClose={(friendSchedules): void => {
          if (mobile) return;
          const shown = new Set([
            ...pinned,
            currentVersion,
            ...friendSchedules,
          ]);
          setCompareState(true, Array.from(shown), undefined, true);
        }}
        setShareBackRemount={setShareBackRemount}
      />
    ),
    [mobile, setCompareState, pinned, currentVersion]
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
          {/* On phones, this is only hidden behind the other tabs. Otherwise
          a look at the calendar would close the course that was opened,
          scroll back to the top and clear a half-typed event. */}
          <div
            style={{
              display: !mobile || tabIndex === 0 ? 'contents' : 'none',
            }}
          >
            {courseContainer}
          </div>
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
