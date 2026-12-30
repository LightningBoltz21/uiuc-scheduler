import React, { useContext, useMemo } from 'react';
import { render, screen } from '@testing-library/react';

import Oscar from '../../data/beans/Oscar';
import Calendar from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import {
  ARRANGED,
  makeCourse,
  makeMeeting,
  makeSection,
  makeTermData,
  NINE_AM,
  TBA,
} from '../../utils/testOscar';

const data = makeTermData({
  'AAA 101': makeCourse('Lecture', {
    A: makeSection('10001', [makeMeeting(NINE_AM, 'MWF')]),
  }),
  'BBB 101': makeCourse('Independent Study', {
    B: makeSection('10002', [makeMeeting(ARRANGED, '')]),
  }),
  'CCC 101': makeCourse('Clinic', {
    C: makeSection('10003', [makeMeeting(ARRANGED, 'MTWRF')]),
  }),
  'DDD 101': makeCourse('Seminar', {
    D: makeSection('10004', [makeMeeting(TBA, 'M')]),
  }),
  'EEE 101': makeCourse('Physical Training', {
    E: makeSection('10005', [makeMeeting(5, 'MW')]),
  }),
  'FFF 101': makeCourse('Field Work', {
    F: makeSection('10006', [makeMeeting(6, 'T')]),
  }),
});
data.caches.periods = [...data.caches.periods, '600 - 720', '730 - 900'];
const oscar = new Oscar(data, '202702');

function TestCalendar({ crns }: { crns: string[] }): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [{ ...state, oscar, pinnedCrns: crns }, setters],
    [state, setters, crns]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <Calendar overlayCrns={[]} />
    </ScheduleContext.Provider>
  );
}

const NOTE = /Sections not shown in view/;

describe('Calendar', () => {
  it('shows a class on each of its days', () => {
    const { container } = render(<TestCalendar crns={['10001']} />);
    expect(container.querySelectorAll('.meeting')).toHaveLength(3);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('notes the classes that it cannot show instead of drawing them', () => {
    const { container } = render(
      <TestCalendar crns={['10002', '10003', '10004', '10005']} />
    );
    expect(container.querySelectorAll('.meeting')).toHaveLength(0);
    expect(screen.getByText(NOTE).textContent).toContain(
      'BBB 101 (B), CCC 101 (C), DDD 101 (D), EEE 101 (E)'
    );
  });

  it('starts at the top for a class that begins before 8 am', () => {
    const { container } = render(<TestCalendar crns={['10006']} />);
    const block = container.querySelector<HTMLElement>('.meeting');
    expect(block?.style.top).toBe('0%');
    // From 8 to 9, of the 14 hours on the calendar
    expect(parseFloat(block?.style.height ?? '')).toBeCloseTo(100 / 14);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
