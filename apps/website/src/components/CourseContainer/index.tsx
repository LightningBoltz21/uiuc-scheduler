import React, { useContext } from 'react';
import ago from 's-ago';

import { Button, Course, CourseAdd, Event, EventAdd, Unlisted } from '..';
import { ScheduleContext } from '../../contexts';
import CourseNavMenu from '../CourseNavMenu';
import { COURSE_TABS, COURSES } from '../../constants';

import 'react-virtualized/styles.css';
import './stylesheet.scss';

export default function CourseContainer(): React.ReactElement {
  const [
    { oscar, events, desiredCourses, colorMap, courseContainerTab },
    { setCourseContainerTab, patchSchedule },
  ] = useContext(ScheduleContext);

  const handleRemoveCourse = (courseId: string): void => {
    const newColorMap = { ...colorMap };
    delete newColorMap[courseId];
    patchSchedule({
      desiredCourses: desiredCourses.filter((id) => id !== courseId),
      colorMap: newColorMap,
    });
  };

  return (
    <div className="CourseContainer">
      <CourseNavMenu
        items={COURSE_TABS}
        currentItem={courseContainerTab}
        onChangeItem={setCourseContainerTab}
      />
      {COURSE_TABS[courseContainerTab] === COURSE_TABS[COURSES] ? (
        <div className="scroller">
          <div className="course-list">
            {desiredCourses.map((courseId) =>
              oscar.findCourse(courseId) !== undefined ? (
                <Course courseId={courseId} key={courseId} />
              ) : (
                <Unlisted
                  key={courseId}
                  label={courseId}
                  color={colorMap[courseId]}
                  onRemove={(): void => handleRemoveCourse(courseId)}
                />
              )
            )}
          </div>
          <CourseAdd className="course-add" />
        </div>
      ) : (
        <div className="scroller">
          {events.map((event) => (
            <Event className="event" event={event} />
          ))}
          <EventAdd className="event-add" />
        </div>
      )}
      <Button className="updated-at">
        Course data fetched {ago(oscar.updatedAt)}
      </Button>
    </div>
  );
}
