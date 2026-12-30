import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { CrawlerSection } from '../../types';
import { Course as CourseBean } from '../../data/beans';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
} from '../../utils/testOscar';
import Course from '.';

function makeTaughtSection(crn: string, instructors: string[]): CrawlerSection {
  const meeting = makeMeeting(NINE_AM, 'MWF');
  meeting[4] = instructors;
  return makeSection(crn, [meeting]);
}

// Course Explorer lists the instructors of a section by name
const oscar = makeOscar({
  'CHEM 102': makeCourse('General Chemistry I', {
    A: makeTaughtSection('10001', ['Doe, J', 'Roe, K']),
    B: makeTaughtSection('10002', ['Roe, K']),
    C: makeTaughtSection('10003', ['Doe, J']),
    D: makeTaughtSection('10004', []),
  }),
});

const patchSchedule = jest.fn();

/** Shows the sections of CHEM 102 */
async function renderSections(excludedCrns: string[] = []): Promise<void> {
  jest.spyOn(CourseBean.prototype, 'fetchGpa').mockResolvedValue({});
  const value = [
    {
      term: '202702',
      oscar,
      desiredCourses: ['CHEM 102'],
      pinnedCrns: [],
      excludedCrns,
      colorMap: {},
    },
    { patchSchedule },
  ] as unknown as ScheduleContextValue;
  render(
    <ScheduleContext.Provider value={value}>
      <Course courseId="CHEM 102" />
    </ScheduleContext.Provider>
  );
  await act(() => Promise.resolve());
  fireEvent.click(screen.getByLabelText('Show Sections'));
}

const getInstructor = (name: string): Element =>
  screen.getByText(name).closest('.Instructor') as Element;

const getSections = (name: string): (string | null)[] =>
  Array.from(getInstructor(name).querySelectorAll('.section-id')).map(
    ({ textContent }) => textContent
  );

describe('Course', () => {
  it('lists a section under each of its instructors', async () => {
    await renderSections();
    expect(getSections('Doe, J')).toEqual(['A', 'C']);
    expect(getSections('Roe, K')).toEqual(['A', 'B']);
    expect(getSections('Not Assigned')).toEqual(['D']);
  });

  it('excludes every section that an instructor teaches', async () => {
    await renderSections();
    const [exclude] = Array.from(
      getInstructor('Roe, K').querySelectorAll(
        '[aria-label="Exclude from Combinations"]'
      )
    );
    fireEvent.click(exclude as Element);
    expect(patchSchedule).toHaveBeenCalledWith({
      excludedCrns: ['10001', '10002'],
      pinnedCrns: [],
    });
  });

  it('keeps the other sections of someone who teaches with them', async () => {
    await renderSections(['10001', '10002']);
    expect(getSections('Doe, J')).toEqual(['C']);
    // Everyone teaches this section together, so it's excluded for both
    screen.getByLabelText('Include A in Combinations');

    fireEvent.click(screen.getByLabelText('Include Roe, K in Combinations'));
    expect(patchSchedule).toHaveBeenLastCalledWith({ excludedCrns: [] });
  });

  it('can bring back a single section', async () => {
    await renderSections(['10002', '10003']);
    expect(getSections('Doe, J')).toEqual(['A']);
    fireEvent.click(screen.getByLabelText('Include C in Combinations'));
    expect(patchSchedule).toHaveBeenLastCalledWith({ excludedCrns: ['10002'] });
  });
});
