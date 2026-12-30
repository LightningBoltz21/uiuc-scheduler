import React, {
  ChangeEvent,
  KeyboardEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';

import { Course } from '..';
import { classes, getRandomColor } from '../../utils/misc';
import { IsViewOnlyContext, ScheduleContext } from '../../contexts';
import { Course as CourseBean } from '../../data/beans';

import './stylesheet.scss';

export type CourseAddProps = {
  className?: string;
};

export default function CourseAdd({
  className,
}: CourseAddProps): React.ReactElement {
  const [{ oscar, desiredCourses, colorMap }, { patchSchedule }] =
    useContext(ScheduleContext);
  const isViewOnly = useContext(IsViewOnlyContext);
  const [keyword, setKeyword] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleChangeKeyword = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      let input = e.target.value.trim();
      const results = /^([A-Z]+)(\d.*)$/i.exec(input);
      if (results != null) {
        const [, subject, number] = results as unknown as [
          string,
          string,
          string
        ];
        input = `${subject} ${number}`;
      }
      setKeyword(input);
    },
    []
  );

  const courses = useMemo(() => {
    const results = /^([A-Z]+) ?((\d.*)?)$/i.exec(keyword.toUpperCase());
    // Wait for the whole term, instead of finding only a few courses
    if (!results || oscar.isPartial) {
      return [];
    }
    const [, subject, number] = results as unknown as [string, string, string];

    setActiveIndex(0);

    return oscar.courses
      .filter(
        (course) =>
          course.subject === subject && course.number.startsWith(number)
      )
      .filter((course) => !desiredCourses.includes(course.id))
      .sort((a, b) => a.number.localeCompare(b.number));
  }, [oscar, keyword, desiredCourses]);

  // On phones, the keyboard hides most of the page. So move the text box to the
  // top of the list, to make room for the courses below it.
  const hasResults = courses.length > 0;
  useEffect(() => {
    if (!hasResults || !window.matchMedia('(hover: none)').matches) return;
    const box = inputRef.current?.closest('.CourseAdd');
    const list = box?.closest('.scroller');
    if (!box || !list) return;
    // The keyboard can push the top of the list out of the screen. Not
    // `offsetTop`, which is wrong on iPhones then, and not `scrollIntoView`,
    // which moves the page away as well.
    const screenTop = (window.visualViewport?.pageTop ?? 0) - window.scrollY;
    const top = Math.max(list.getBoundingClientRect().top, screenTop);
    list.scrollTop += Math.max(0, box.getBoundingClientRect().top - top);
  }, [hasResults]);

  const handleAddCourse = useCallback(
    (course: CourseBean) => {
      // Keeps the text, since nothing can be saved until it's connected
      if (isViewOnly) return;
      if (desiredCourses.includes(course.id)) return;
      patchSchedule({
        desiredCourses: [...desiredCourses, course.id],
        colorMap: {
          ...colorMap,
          [course.id]: getRandomColor(Object.values(colorMap)),
        },
      });
      setKeyword('');
      inputRef.current?.focus();
    },
    [isViewOnly, desiredCourses, colorMap, inputRef, patchSchedule]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      const choose = (index: number): void => {
        setActiveIndex(index);
        // Keep it on the screen, or the text box if it's the first one
        const course = containerRef.current?.querySelectorAll('.Course')[index];
        (index === 0 ? inputRef.current : course)?.scrollIntoView({
          block: 'nearest',
        });
      };
      switch (e.key) {
        case 'Enter': {
          const course = courses[activeIndex];
          if (course != null) {
            handleAddCourse(course);
          }
          break;
        }
        case 'ArrowDown':
          choose(Math.min(activeIndex + 1, courses.length - 1));
          break;
        case 'ArrowUp':
          choose(Math.max(activeIndex - 1, 0));
          break;
        default:
          return;
      }
      e.preventDefault();
    },
    [courses, handleAddCourse, activeIndex]
  );

  const activeCourse = courses[activeIndex];

  /** Explains why there are no courses for what was typed */
  const getEmptyMessage = (): string => {
    if (oscar.isPartial) return 'Loading the list of courses...';

    const text = keyword.toUpperCase();
    const added = desiredCourses.filter(
      (id) => text.includes(' ') && id.startsWith(text)
    );
    if (added.length > 0) {
      return `Already in your schedule: ${added.join(', ')}`;
    }

    const hint = 'Type a subject and a number, like CS 225.';
    const isStartOfSubject = oscar.courses.some(({ subject }) =>
      subject.startsWith(text)
    );
    return isStartOfSubject ? hint : `No courses found this term. ${hint}`;
  };

  return (
    <div className={classes('CourseAdd', className)} ref={containerRef}>
      <div className="add">
        <div className="primary">
          <FontAwesomeIcon
            className={classes('icon', courses.length > 0 && 'active')}
            fixedWidth
            icon={faPlus}
          />
          <div className="keyword-wrapper">
            {activeCourse && (
              // Screen readers read this out whenever it changes
              <div className={classes('keyword', 'autocomplete')} role="status">
                {activeCourse.id}
              </div>
            )}
            <input
              type="text"
              ref={inputRef}
              value={keyword}
              onChange={handleChangeKeyword}
              className="keyword"
              placeholder="Add a course, like CS 225"
              onKeyDown={handleKeyDown}
            />
          </div>
        </div>
      </div>
      {courses.length > 0 ? (
        courses.map((course) => (
          <Course
            key={course.id}
            className={classes(course === activeCourse && 'active')}
            courseId={course.id}
            onAddCourse={(): void => handleAddCourse(course)}
          />
        ))
      ) : keyword !== '' ? (
        <div className="empty-message" role="status">
          {getEmptyMessage()}
        </div>
      ) : (
        <div className="disclaimer">
          Disclaimer: UIUC Scheduler should be used as general reference only,
          and users are solely responsible for ensuring any information
          including registration restrictions.
        </div>
      )}
    </div>
  );
}
