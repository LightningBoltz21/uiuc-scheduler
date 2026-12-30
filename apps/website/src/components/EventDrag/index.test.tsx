import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Calendar from '../Calendar';
import { RECURRING_EVENTS } from '../../constants';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { defaultSchedule, Schedule } from '../../data/types';

// Events can only be drawn on devices with a mouse
jest.mock('../../hooks/useMedia', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const DRAFT = /New Recurring Event/;

let events: Schedule['events'];

function TestCalendar(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [schedule, setSchedule] = useState<Schedule>(
    defaultSchedule as Schedule
  );
  events = schedule.events;

  const value = useMemo<ScheduleContextValue>(
    () => [
      { ...state, ...schedule, courseContainerTab: RECURRING_EVENTS },
      {
        ...setters,
        setCourseContainerTab: (): void => undefined,
        patchSchedule: (patch): void =>
          setSchedule((current) => ({ ...current, ...patch } as Schedule)),
      },
    ],
    [state, setters, schedule]
  );

  return (
    <ScheduleContext.Provider value={value}>
      <Calendar overlayCrns={[]} />
    </ScheduleContext.Provider>
  );
}

type PointerType = 'pointerDown' | 'pointerMove' | 'pointerUp';

/** Presses, moves or releases on Monday. An hour is 100 px, from 8 am. */
function point(type: PointerType, clientY: number): void {
  const calendar = document.querySelector('.Calendar') as Element;
  const overlay = document.querySelector('.event-drag-overlay') as Element;
  // While drawing, the overlay gets the events of the pointer
  fireEvent[type](type === 'pointerDown' ? calendar : overlay, {
    pointerId: 1,
    clientX: 50,
    clientY,
  });
}

describe('EventDrag', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    // The test environment has no pointers and elements have no size
    window.PointerEvent = MouseEvent as typeof PointerEvent;
    document.elementFromPoint = (): null => null;
    HTMLElement.prototype.setPointerCapture = (): void => undefined;
    HTMLElement.prototype.hasPointerCapture = (): boolean => false;
    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 500,
      height: 1400,
    } as DOMRect);

    frames = [];
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      frames.push(frame);
      return frames.length;
    });
    render(<TestCalendar />);
  });

  const drawNextFrame = (): void =>
    act(() => frames.splice(0).forEach((frame) => frame(0)));

  it('shows the event while drawing it', () => {
    point('pointerDown', 200);
    point('pointerMove', 300);
    drawNextFrame();
    expect(screen.getByText(DRAFT)).toBeTruthy();
    expect(events).toEqual([]);
  });

  it('adds only one event when the mouse is released quickly', () => {
    point('pointerDown', 200);
    point('pointerMove', 300);
    // Before the browser has drawn the last movement
    point('pointerUp', 300);
    drawNextFrame();
    expect(events).toMatchObject([
      { days: ['M'], period: { start: 10 * 60, end: 11 * 60 } },
    ]);
    expect(screen.getAllByText(DRAFT)).toHaveLength(1);
  });

  it('leaves nothing behind when a touch turns into scrolling', () => {
    point('pointerDown', 200);
    point('pointerMove', 300);
    fireEvent.pointerCancel(
      document.querySelector('.event-drag-overlay') as Element
    );
    drawNextFrame();
    expect(screen.queryByText(DRAFT)).toBeNull();
    expect(events).toEqual([]);
  });
});
