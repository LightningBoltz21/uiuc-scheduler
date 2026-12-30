import React, {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  faBan,
  faChair,
  faThumbtack,
  faTimes,
} from '@fortawesome/free-solid-svg-icons';

import { classes, periodToString } from '../../utils/misc';
import { getCourseExplorerUrl } from '../../utils/semesters';
import { ActionRow } from '..';
import { OverlayCrnsContext, ScheduleContext } from '../../contexts';
import { Section as SectionBean } from '../../data/beans';
import { Seating } from '../../data/beans/Section';
import { ErrorWithFields, softError } from '../../log';
import Tooltip from '../Tooltip';

import './stylesheet.scss';

export type SectionProps = {
  className?: string;
  section: SectionBean;
  pinned: boolean;
  color: string | undefined;
};

export default function Section({
  className,
  section,
  pinned,
  color,
}: SectionProps): React.ReactElement {
  const [{ term, pinnedCrns, excludedCrns }, { patchSchedule }] =
    useContext(ScheduleContext);
  const [, setOverlayCrns] = useContext(OverlayCrnsContext);
  const [seating, setSeating] = useState<Seating>([[], 0]);

  // Only check the availability once the tooltip has been open for a moment,
  // so that moving the mouse past it doesn't send a request.
  // This is a ref because the component re-renders while it is hovered.
  const hoverTimeout = useRef<number | undefined>(undefined);
  const cancelHover = (): void => window.clearTimeout(hoverTimeout.current);
  const handleHover = (): void => {
    cancelHover();
    hoverTimeout.current = window.setTimeout(() => {
      section
        .fetchSeating(term)
        .then((newSeating) => {
          setSeating(newSeating);
        })
        .catch((err) =>
          softError(
            new ErrorWithFields({
              message: 'error while fetching seating',
              source: err,
              fields: { crn: section.crn, term: section.term },
            })
          )
        );
    }, 333);
  };
  useEffect(() => cancelHover, []);

  const excludeSection = useCallback(
    (sect: SectionBean) => {
      // This removes the section from the list, so `onMouseLeave` never runs
      setOverlayCrns([]);
      patchSchedule({
        excludedCrns: [...excludedCrns, sect.crn],
        pinnedCrns: pinnedCrns.filter((crn) => crn !== sect.crn),
      });
    },
    [pinnedCrns, excludedCrns, patchSchedule, setOverlayCrns]
  );

  const pinSection = useCallback(
    (sect: SectionBean) => {
      if (pinnedCrns.includes(sect.crn)) {
        patchSchedule({
          pinnedCrns: pinnedCrns.filter((crn) => crn !== sect.crn),
        });
      } else {
        patchSchedule({
          pinnedCrns: [...pinnedCrns, sect.crn],
          excludedCrns: excludedCrns.filter((crn) => crn !== sect.crn),
        });
      }
    },
    [pinnedCrns, excludedCrns, patchSchedule]
  );

  const excludeTooltipId = useId();
  const sectionTooltipId = useId();
  return (
    <ActionRow
      label={
        <div className="section-label">
          <span className="section-id">{section.id}</span>
          {section.title && (
            <span className="section-title">{section.title}</span>
          )}
          <span className="schedule-type">{section.scheduleType}</span>
        </div>
      }
      className={classes('Section', className)}
      onMouseEnter={(): void => setOverlayCrns([section.crn])}
      onMouseLeave={(): void => setOverlayCrns([])}
      actions={[
        {
          icon: pinned ? faTimes : faThumbtack,
          onClick: (): void => pinSection(section),
          'aria-label': `${pinned ? 'Unselect' : 'Select'} ${section.id}`,
        },
        {
          icon: faChair,
          id: sectionTooltipId,
          href: getCourseExplorerUrl(term, section.course.id),
          'aria-label': `Open ${section.id} in Course Explorer`,
        },
        {
          icon: faBan,
          id: excludeTooltipId,
          tooltip: 'Exclude from Combinations',
          onClick: (): void => excludeSection(section),
        },
      ]}
      style={pinned ? { backgroundColor: color } : undefined}
    >
      <div className="section-details">
        <div className="delivery-mode" />
        <div className="meeting-container">
          {section.meetings.map((meeting, i) => {
            return (
              <div className="meeting" key={i}>
                <span className="days">{meeting.days.join('')}</span>
                <span className="period">{periodToString(meeting.period)}</span>
              </div>
            );
          })}
        </div>

        <Tooltip
          anchorId={sectionTooltipId}
          className="tooltip"
          variant="dark"
          place="top"
          afterShow={(): void => handleHover()}
          afterHide={cancelHover}
        >
          {seating[0].length === 0 ? (
            `Loading availability...`
          ) : typeof seating[0][0] === 'number' ? (
            <div>
              <b>Status: </b>
              <span
                style={{
                  color:
                    seating[0][0] === 1
                      ? '#4ade80'
                      : seating[0][0] === 0
                      ? '#f87171'
                      : '#fb923c',
                  fontWeight: 'bold',
                }}
              >
                {((section as unknown as Record<string, unknown>)[
                  'availabilityText'
                ] as string | undefined) || 'Unknown'}
              </span>
            </div>
          ) : (
            `Availability: N/A`
          )}
        </Tooltip>
      </div>
    </ActionRow>
  );
}
