import React, { useContext } from 'react';

import { periodToString, unique } from '../../utils/misc';
import { ScheduleContext } from '../../contexts';
import { Period } from '../../types';
import { TimeBlocks } from '..';
import { TimeBlockPosition, SizeInfo } from '../TimeBlocks';

import './stylesheet.scss';

export interface SectionBlockPosition extends TimeBlockPosition {
  rowIndex: number;
  rowSize: number;
  period: Period;
  crn: string;
}

export type SectionBlocksProps = {
  crn: string;
  schedule?: string;
  // Only shown when comparing schedules
  owner?: string;
  scheduleName?: string;
  overlay?: boolean;
  capture: boolean;
  includeDetailsPopover: boolean;
  includeContent: boolean;
  sizeInfo: SizeInfo;
  canBeTabFocused?: boolean;
  deviceHasHover?: boolean;
  selectedMeeting?: [meetingIndex: number, day: string] | null;
  onSelectMeeting?: (
    meeting: [meetingIndex: number, day: string] | null
  ) => void;
};

export default function SectionBlocks({
  crn,
  schedule,
  owner,
  scheduleName,
  overlay = false,
  capture,
  sizeInfo,
  includeDetailsPopover,
  includeContent,
  canBeTabFocused = false,
  deviceHasHover = true,
  selectedMeeting,
  onSelectMeeting,
}: SectionBlocksProps): React.ReactElement | null {
  const [{ oscar }] = useContext(ScheduleContext);

  const section = oscar.findSection(crn);
  if (section == null) return null;

  return (
    <div>
      {section.meetings.map((meeting, i) => {
        const { period } = meeting;
        if (period == null) return;

        // Some classes have two rooms at the same time. Their blocks would
        // cover each other, so show one block with both rooms.
        const sameTime = section.meetings.filter(
          (other) =>
            other.period?.start === period.start &&
            other.period.end === period.end &&
            other.days.join('') === meeting.days.join('')
        );
        if (sameTime[0] !== meeting) return;
        const rooms = unique(sameTime.map(({ where }) => where)).join(' & ');

        return (
          <TimeBlocks
            key={`${section.course.id}-${section.id}-${i}`}
            id={section.course.id}
            meetingIndex={i}
            period={period}
            days={meeting.days.filter((day) => day !== 'S' && day !== 'U')}
            contentHeader={[
              {
                className: 'course-id',
                content: section.course.id,
              },
              {
                className: 'section-id',
                content: section.id,
              },
            ]}
            contentBody={[
              {
                className: 'period',
                content: periodToString(period),
              },
              {
                className: 'where',
                content: rooms,
              },
              {
                className: 'instructors',
                content: meeting.instructors.join(', '),
              },
            ]}
            popover={[
              { name: 'Owner', content: owner },
              { name: 'Schedule', content: scheduleName },
              {
                name: 'Course Name',
                content: section.course.title,
              },
              { name: 'Section Title', content: section.title },
              {
                name: 'Instructors',
                content: meeting.instructors.join(', ') || 'TBA',
              },
              {
                name: 'Location',
                content: rooms,
              },
              {
                name: 'CRN',
                content: section.crn,
              },
              {
                name: 'Credit Hours',
                content: section.credits.toString(),
              },
            ]}
            overlay={overlay}
            capture={capture}
            sizeInfo={sizeInfo}
            includeDetailsPopover={includeDetailsPopover}
            includeContent={includeContent}
            canBeTabFocused={canBeTabFocused}
            deviceHasHover={deviceHasHover}
            selectedMeeting={selectedMeeting}
            onSelectMeeting={onSelectMeeting}
            schedule={schedule}
          />
        );
      })}
    </div>
  );
}
