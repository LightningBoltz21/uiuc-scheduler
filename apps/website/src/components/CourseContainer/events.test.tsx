import React, { useContext, useMemo, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import CourseContainer from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { RECURRING_EVENTS } from '../../constants';
import { defaultSchedule, Schedule } from '../../data/types';

function TestEvents({ names }: { names: string[] }): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [schedule, setSchedule] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    events: names.map((name) => ({
      id: name,
      name,
      period: { start: 600, end: 660 },
      days: ['M'],
    })),
  });
  const value = useMemo<ScheduleContextValue>(
    () => [
      { ...state, ...schedule, courseContainerTab: RECURRING_EVENTS },
      {
        ...setters,
        patchSchedule: (patch): void => setSchedule({ ...schedule, ...patch }),
      },
    ],
    [state, setters, schedule]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <CourseContainer />
    </ScheduleContext.Provider>
  );
}

const getButtons = (name: string): NodeListOf<Element> | undefined =>
  screen.getByText(name).closest('.Event')?.querySelectorAll('.action');

it('keeps the event that is being edited when another one is removed', () => {
  render(<TestEvents names={['Work', 'Gym', 'Club']} />);
  fireEvent.click(getButtons('Gym')?.[0] as Element);
  const input = screen.getByDisplayValue('Gym');
  fireEvent.change(input, { target: { value: 'Gym with Sam' } });

  // The last button removes the event
  const buttons = getButtons('Work');
  fireEvent.click(buttons?.[buttons.length - 1] as Element);

  expect(screen.queryByText('Work')).toBeNull();
  screen.getByDisplayValue('Gym with Sam');
  // This one isn't being edited
  screen.getByText('Club');
});
