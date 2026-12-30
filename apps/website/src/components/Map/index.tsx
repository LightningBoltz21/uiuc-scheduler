import React, { useContext, useState } from 'react';

import MapView, { MapLocation } from '../MapView';
import { ScheduleContext } from '../../contexts';
import DaySelection, { CourseDateItem, Day } from '../DaySelection';

import './stylesheet.scss';

// Data for both `<MapView>` and `<DaySelection>`
type CourseMeeting = CourseDateItem & MapLocation;

const WEEKDAYS = ['M', 'T', 'W', 'R', 'F'] as const;

export default function Map(): React.ReactElement {
  const [{ oscar, pinnedCrns }] = useContext(ScheduleContext);
  const [activeDay, setActiveDay] = useState<Day | ''>('ALL');

  const getFirstDay = ({ daysOfWeek }: CourseMeeting): number =>
    WEEKDAYS.findIndex((day) => daysOfWeek.includes(day));
  // A class can meet in different places on different days
  const meetings = pinnedCrns
    .flatMap((crn) => {
      const section = oscar.findSection(crn);
      if (section == null) return [];
      return section.meetings.map<CourseMeeting>((meeting) => ({
        id: section.course.id,
        title: section.course.title,
        times: meeting.period,
        daysOfWeek: meeting.days,
        section: section.id,
        coords: meeting.location,
      }));
    })
    .filter((meeting) => getFirstDay(meeting) !== -1)
    .sort(
      (a, b) =>
        getFirstDay(a) - getFirstDay(b) ||
        (a.times?.start ?? 0) - (b.times?.start ?? 0)
    );

  const getMeetingsOn = (day: string): CourseMeeting[] =>
    meetings
      .filter(({ daysOfWeek }) => daysOfWeek.includes(day))
      .sort((a, b) => (a.times?.start ?? 0) - (b.times?.start ?? 0));
  const courseDateMap: Record<Day, CourseMeeting[]> = {
    ALL: meetings,
    M: getMeetingsOn('M'),
    T: getMeetingsOn('T'),
    W: getMeetingsOn('W'),
    R: getMeetingsOn('R'),
    F: getMeetingsOn('F'),
  };

  return (
    <div className="map-content">
      <DaySelection
        courseDateMap={courseDateMap}
        activeDay={activeDay}
        setActiveDay={setActiveDay}
        hasSections={pinnedCrns.length > 0}
      />
      <MapView locations={activeDay === '' ? [] : courseDateMap[activeDay]} />
    </div>
  );
}
