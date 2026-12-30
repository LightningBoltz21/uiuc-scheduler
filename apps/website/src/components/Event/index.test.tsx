import React, { useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Event from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { Event as EventData } from '../../types';

const gym: EventData = {
  id: '1',
  name: 'Gym',
  period: { start: 600, end: 660 },
  days: ['M'],
};

/** What dragging the event on the calendar does */
let moveEvent: (moved: Partial<EventData>) => void;

function TestEvent(): React.ReactElement {
  const [state, setState] = useState({ events: [gym], colorMap: {} });
  moveEvent = (moved): void =>
    setState({ ...state, events: [{ ...gym, ...moved }] });
  const value = useMemo(
    () => [
      state,
      {
        patchSchedule: (patch: Partial<typeof state>): void =>
          setState({ ...state, ...patch }),
      },
    ],
    [state]
  ) as unknown as ScheduleContextValue;
  return (
    <ScheduleContext.Provider value={value}>
      <Event event={state.events[0] ?? gym} />
    </ScheduleContext.Provider>
  );
}

/** Opens the form and types another name */
function startEditing(): HTMLElement {
  render(<TestEvent />);
  fireEvent.click(screen.getByLabelText('Edit Event'));
  const input = screen.getByPlaceholderText('Event Name');
  fireEvent.change(input, { target: { value: 'Yoga' } });
  return input;
}

describe('Event', () => {
  it('can be edited', () => {
    startEditing();
    fireEvent.click(screen.getByText('Save'));
    screen.getByText('Yoga');
  });

  it.each([
    ['Cancel', (): unknown => fireEvent.click(screen.getByText('Cancel'))],
    [
      'Escape',
      (input: HTMLElement): unknown =>
        fireEvent.keyDown(input, { key: 'Escape' }),
    ],
  ])('stays as it was after %s', (_, cancel) => {
    cancel(startEditing());
    screen.getByText('Gym');
    expect(screen.queryByText('Save')).toBeNull();
  });

  it('keeps what was typed when the event is dragged', () => {
    const input = startEditing() as HTMLInputElement;
    const isChosen = (day: string): string | null =>
      screen.getByLabelText(day).getAttribute('aria-pressed');

    fireEvent.click(screen.getByLabelText('Friday'));
    act(() => moveEvent({ period: { start: 660, end: 720 } }));
    expect(input.value).toBe('Yoga');
    expect(isChosen('Friday')).toBe('true');
    screen.getByDisplayValue('11:00');
    screen.getByDisplayValue('12:00');

    act(() => moveEvent({ days: ['T'] }));
    expect(isChosen('Monday')).toBe('false');
    expect(isChosen('Tuesday')).toBe('true');
    fireEvent.click(screen.getByText('Save'));
    screen.getByText('Yoga');
  });
});
