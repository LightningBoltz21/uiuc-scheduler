import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Course from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { CrawlerSection } from '../../types';
import { makeCourse, makeOscar, makeSection } from '../../utils/testOscar';

const taughtBy = (crn: string, instructor: string): CrawlerSection =>
  makeSection(crn, [[0, 'M', '1 Hall', -1, [instructor], 0, -1, -1]]);
const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', {
    A: taughtBy('10001', 'Doe, J'),
    B: taughtBy('10002', 'Roe, K'),
  }),
});
const GRADES = {
  'CS 225': [
    { last: 'Doe', first: 'Jane', gpa: 3.27, students: 300 },
    { last: 'Poe', first: 'Lee', gpa: 3.67, students: 100 },
  ],
};

/** Shows a course and its instructors, after an answer from the server */
async function showCourse(answer: unknown): Promise<void> {
  window.fetch = jest.fn().mockResolvedValue(answer);
  const schedule = {
    term: '202702',
    oscar,
    desiredCourses: ['CS 225'],
    pinnedCrns: [],
    excludedCrns: [],
    colorMap: {},
  };
  const value = [schedule, {}] as unknown as ScheduleContextValue;
  render(
    <ScheduleContext.Provider value={value}>
      <Course courseId="CS 225" />
    </ScheduleContext.Provider>
  );
  fireEvent.click(screen.getByLabelText('Show Sections'));
  screen.getByText('Course GPA: Loading...');
  await act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0);
      })
  );
}
const getGrades = (): (string | null)[] =>
  Array.from(document.querySelectorAll('.gpa')).map((gpa) => gpa.textContent);

describe('the grades of a course', () => {
  // The site remembers downloads, so the failed one comes first
  it('are missing if they cannot be downloaded', async () => {
    await showCourse({ status: 500, ok: false });
    expect(getGrades()).toEqual([
      'Course GPA: N/A',
      'Instructor GPA: N/A',
      'Instructor GPA: N/A',
    ]);
  });

  it('are the averages of the course and of each instructor', async () => {
    const json = (): Promise<unknown> => Promise.resolve(GRADES);
    await showCourse({ status: 200, ok: true, json });
    expect(getGrades()).toEqual([
      'Course GPA: 3.37',
      'Instructor GPA: 3.27',
      // There are no grades for this one
      'Instructor GPA: N/A',
    ]);
  });
});

it('links to the ratings of an instructor', async () => {
  await showCourse({ status: 500, ok: false });
  const [link] = screen.getAllByLabelText('View Instructor Ratings');
  const address = new URL((link as HTMLAnchorElement).href);
  expect(address.hostname).toBe('www.ratemyprofessors.com');
  expect(address.searchParams.get('q')).toBe('Doe, J');
});
