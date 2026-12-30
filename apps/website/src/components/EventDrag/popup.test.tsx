import React, { useContext, useMemo } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Calendar from '../Calendar';
import { RECURRING_EVENTS } from '../../constants';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';

// Events can only be drawn on devices with a mouse
jest.mock('../../hooks/useMedia', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const WORK = {
  id: '1',
  name: 'Work',
  days: ['M'],
  period: { start: 10 * 60, end: 11 * 60 },
};

function TestCalendar(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      { ...state, events: [WORK], courseContainerTab: RECURRING_EVENTS },
      setters,
    ],
    [state, setters]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <Calendar overlayCrns={[]} />
    </ScheduleContext.Provider>
  );
}

function press(element: Element): void {
  document.elementFromPoint = (): Element => element;
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 50, clientY: 500 });
}

const isDrawing = (): boolean =>
  document.querySelector('.meeting--draft') !== null;

it('selects text in the details of an event, instead of drawing one', () => {
  // The test environment has no pointers and elements have no size
  window.PointerEvent = MouseEvent as typeof PointerEvent;
  HTMLElement.prototype.setPointerCapture = (): void => undefined;
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ left: 0, top: 0, width: 500, height: 1400 } as DOMRect);
  render(<TestCalendar />);

  fireEvent.click(screen.getByText(/Work/));
  press(screen.getByText('M 10:00 - 11:00 am'));
  expect(isDrawing()).toBe(false);

  // An empty place on the calendar still works
  press(document.querySelector('.days') as Element);
  expect(isDrawing()).toBe(true);
});
