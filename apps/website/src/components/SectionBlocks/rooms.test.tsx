import React, { useContext, useMemo } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { Calendar } from '..';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { CrawlerMeeting } from '../../types';
import {
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TEN_AM,
} from '../../utils/testOscar';

function meetIn(room: string, period = NINE_AM): CrawlerMeeting {
  const meeting = makeMeeting(period, 'M');
  meeting[2] = room;
  return meeting;
}

const oscar = makeOscar({
  'ARTF 105': makeCourse('Drawing', {
    // At the same time in two rooms, and later in one of them again
    A: makeSection('10001', [
      meetIn('Studio 12'),
      meetIn('Studio 228'),
      meetIn('Studio 12', TEN_AM),
    ]),
  }),
});

function TestCalendar(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [{ ...state, oscar, pinnedCrns: ['10001'] }, setters],
    [state, setters]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <Calendar overlayCrns={[]} />
    </ScheduleContext.Provider>
  );
}

it('shows both rooms of a class that has two at the same time', () => {
  const { container } = render(<TestCalendar />);
  const blocks = Array.from(container.querySelectorAll('.meeting'));
  expect(
    blocks.map((block) => block.querySelector('.where')?.textContent)
  ).toEqual(['Studio 12 & Studio 228', 'Studio 12']);

  fireEvent.click(blocks[0] as Element);
  const location = screen.getByText('Location').closest('tr');
  expect(location?.textContent).toBe('LocationStudio 12 & Studio 228');
});

it('draws it as wide as any other class', () => {
  const { container } = render(<TestCalendar />);
  const blocks = Array.from(
    container.querySelectorAll<HTMLElement>('.meeting')
  );
  expect(blocks.map(({ style }) => [style.left, style.width])).toEqual([
    ['0%', '20%'],
    ['0%', '20%'],
  ]);
});
