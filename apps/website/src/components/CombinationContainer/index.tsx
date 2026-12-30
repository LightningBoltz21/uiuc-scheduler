import React, { useCallback, useContext, useMemo, useState } from 'react';
import {
  AutoSizer as _AutoSizer,
  AutoSizerProps,
  List as _List,
  ListProps,
} from 'react-virtualized';

import { Button, Calendar, Select } from '..';
import { OverlayCrnsContext, ScheduleContext } from '../../contexts';
import { SORTING_OPTIONS } from '../../data/bestCombinations';
import Modal from '../Modal';

import 'react-virtualized/styles.css';
import './stylesheet.scss';

// Workaround for problem with `react-virtualized` types resolving to wrong
// version of @types/react:
// From https://github.com/bvaughn/react-virtualized/issues/1739#issuecomment-1264276522
const List = _List as unknown as React.ComponentType<ListProps>;
const AutoSizer = _AutoSizer as unknown as React.ComponentType<AutoSizerProps>;

// Nobody scrolls through more schedules than this
const MAX_COMBINATIONS = 1000;

export type ComparisonPanelProps = {
  compare?: boolean;
};

export default function CombinationContainer({
  compare = false,
}: ComparisonPanelProps): React.ReactElement {
  const [
    {
      oscar,
      desiredCourses,
      pinnedCrns,
      excludedCrns,
      events,
      sortingOptionIndex,
    },
    { patchSchedule },
  ] = useContext(ScheduleContext);
  const [, setOverlayCrns] = useContext(OverlayCrnsContext);

  const [confirmReset, setConfirmReset] = useState(false);
  const handleResetPinnedCrns = useCallback(() => {
    setConfirmReset(true);
  }, []);

  const hasCourses = desiredCourses.length > 0;
  const { crnsList, hasMore } = useMemo(
    () =>
      oscar.getBestCombinations(
        desiredCourses,
        pinnedCrns,
        excludedCrns,
        events,
        sortingOptionIndex,
        MAX_COMBINATIONS
      ),
    [
      oscar,
      desiredCourses,
      pinnedCrns,
      excludedCrns,
      events,
      sortingOptionIndex,
    ]
  );

  return (
    <>
      <div className="CombinationContainer">
        {compare ? (
          <div className="turn-off-compare-text">
            Turn compare schedules off to view section combinations!
          </div>
        ) : (
          <>
            <Select
              onChange={(newSortingOptionIndex): void =>
                patchSchedule({ sortingOptionIndex: newSortingOptionIndex })
              }
              current={sortingOptionIndex}
              options={SORTING_OPTIONS.map(({ label }, id) => ({ id, label }))}
            />
            <Button
              className="reset"
              onClick={handleResetPinnedCrns}
              disabled={pinnedCrns.length === 0}
            >
              Reset Sections
            </Button>
            {!hasCourses && (
              <div className="combinations-text">
                Add your courses to see all the schedules that are possible.
              </div>
            )}
            {crnsList.length === 0 && (
              <div className="combinations-text">
                {hasMore
                  ? 'No combination found yet. There are too many to check, so ' +
                    'try selecting or excluding some sections.'
                  : 'No combination fits. Some of these courses or selected ' +
                    'sections overlap, so try removing a course or resetting ' +
                    'sections.'}
              </div>
            )}
            {crnsList.length > 0 && hasMore && (
              <div className="combinations-text">
                Showing the top {crnsList.length.toLocaleString()} schedules.
                Select or exclude sections to see others.
              </div>
            )}
            <div className="scroller">
              <AutoSizer>
                {({ width, height }): React.ReactElement => (
                  <List
                    width={width}
                    height={height}
                    // Each combination can have the focus instead
                    tabIndex={-1}
                    aria-label="Schedule Combinations"
                    containerRole="row"
                    // Without courses, the only combination is an empty one
                    rowCount={hasCourses ? crnsList.length : 0}
                    rowHeight={108}
                    /*
                    List.rowRenderer is a normal render prop,
                    not a component.
                    */
                    // eslint-disable-next-line max-len
                    // eslint-disable-next-line react/no-unstable-nested-components
                    rowRenderer={({
                      index,
                      key,
                      style,
                    }): React.ReactElement => {
                      const crns = crnsList[index] as string[];
                      const choose = (): void => {
                        // Without this, it stays on the calendar after it's
                        // reset: choosing one removes the others from the list,
                        // so `onMouseLeave` never runs
                        setOverlayCrns([]);
                        patchSchedule({
                          pinnedCrns: [...pinnedCrns, ...crns],
                        });
                      };
                      const sectionNames = crns.map((crn) => {
                        const section = oscar.findSection(crn);
                        return section && `${section.course.id} ${section.id}`;
                      });
                      return (
                        <div
                          className="list-item"
                          style={style}
                          key={key}
                          role="gridcell"
                        >
                          <div
                            className="combination"
                            role="button"
                            tabIndex={0}
                            aria-label={[
                              `Schedule ${index + 1}`,
                              ...sectionNames,
                            ].join(', ')}
                            onMouseEnter={(): void => setOverlayCrns(crns)}
                            onMouseLeave={(): void => setOverlayCrns([])}
                            onFocus={(): void => setOverlayCrns(crns)}
                            onBlur={(): void => setOverlayCrns([])}
                            onClick={choose}
                            onKeyDown={(e): void => {
                              if (e.key !== 'Enter' && e.key !== ' ') return;
                              e.preventDefault();
                              choose();
                            }}
                          >
                            <div className="number">{index + 1}</div>
                            <Calendar
                              className="calendar-preview"
                              overlayCrns={crns}
                              isAutosized
                              compare={compare}
                              preview
                            />
                          </div>
                        </div>
                      );
                    }}
                  />
                )}
              </AutoSizer>
            </div>
          </>
        )}
      </div>

      <Modal
        show={confirmReset}
        label="Reset confirmation"
        onHide={(): void => setConfirmReset(false)}
        buttons={[
          {
            label: 'Cancel',
            cancel: true,
            onClick: (): void => setConfirmReset(false),
          },
          {
            label: 'Reset',
            onClick: (): void => {
              setConfirmReset(false);
              patchSchedule({
                pinnedCrns: [],
              });
            },
          },
        ]}
      >
        <div style={{ textAlign: 'center' }}>
          <h2>Reset confirmation</h2>
          <p>Are you sure you want to reset selected sections?</p>
        </div>
      </Modal>
    </>
  );
}
