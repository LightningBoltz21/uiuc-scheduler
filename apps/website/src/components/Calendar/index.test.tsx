import React, { useContext, useMemo } from 'react';
import { render, screen } from '@testing-library/react';

import Calendar from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import {
  ARRANGED,
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TBA,
} from '../../utils/testOscar';

const oscar = makeOscar({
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
});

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

  it('notes the classes without a set time instead of drawing them', () => {
    const { container } = render(
      <TestCalendar crns={['10002', '10003', '10004']} />
    );
    expect(container.querySelectorAll('.meeting')).toHaveLength(0);
    expect(screen.getByText(NOTE).textContent).toContain(
      'BBB 101 (B), CCC 101 (C), DDD 101 (D)'
    );
  });
});
