import React from 'react';
import { render } from '@testing-library/react';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../../data/beans/Oscar';
import Section from '.';
import { Section as SectionBean } from '../../data/beans';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';

// Importing every component would include the map library
jest.mock('..', () => ({
  ActionRow: jest.requireActual<{ default: unknown }>('../ActionRow').default,
  Button: jest.requireActual<{ default: unknown }>('../Button').default,
}));

const section = {
  id: 'AL1',
  crn: '31208',
  scheduleType: 'Lecture',
  meetings: [],
  course: { id: 'CS 225' },
} as unknown as SectionBean;

describe('Section', () => {
  it.each([
    ['202702', '2027/spring'],
    ['202705', '2027/summer'],
    ['202708', '2027/fall'],
    ['202712', '2027/winter'],
  ])('links to the page of its course in term %s', (term, path) => {
    const value = [
      { term, pinnedCrns: [], excludedCrns: [] },
      {},
    ] as unknown as ScheduleContextValue;
    const { container } = render(
      <ScheduleContext.Provider value={value}>
        <Section section={section} pinned={false} color={undefined} />
      </ScheduleContext.Provider>
    );
    expect(container.querySelector('a')?.href).toBe(
      `https://courses.illinois.edu/schedule/${path}/CS/225`
    );
  });
});
