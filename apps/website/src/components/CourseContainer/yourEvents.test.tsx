import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { Calendar, CourseContainer } from '..';
import { RECURRING_EVENTS } from '../../constants';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { defaultSchedule, Schedule } from '../../data/types';
import { Event } from '../../types';

// Adds, changes and removes events in the list and on the calendar

// Events can only be drawn and dragged with a mouse
jest.mock('../../hooks/useMedia', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const TEN = 10 * 60;
const GYM: Event = {
  id: '1',
  name: 'Gym',
  period: { start: TEN, end: TEN + 45 },
  days: ['M', 'W'],
};
const WORK: Event = {
  id: '2',
  name: 'Work',
  period: { start: 14 * 60, end: 17 * 60 },
  days: ['F'],
};

let schedule: Schedule;

function Page(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [current, setCurrent] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    events: [GYM, WORK],
    colorMap: { 1: '#111111', 2: '#222222' },
  });
  schedule = current;
  const value = useMemo<ScheduleContextValue>(
    () => [
      { ...state, ...current, courseContainerTab: RECURRING_EVENTS },
      {
        ...setters,
        patchSchedule: (patch): void => setCurrent({ ...current, ...patch }),
        setCourseContainerTab: (): void => undefined,
      },
    ],
    [state, setters, current]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <CourseContainer />
      <Calendar overlayCrns={[]} />
    </ScheduleContext.Provider>
  );
}

const NEW_ID = expect.stringMatching(/^\d{13}$/) as string;
const click = (element: Element | null): void => {
  if (element === null) throw new Error('There is nothing to click');
  fireEvent.click(element);
};
/** Fills in the first form, which is the one of an event that is edited */
const fill = (label: string, value: string): boolean =>
  fireEvent.change(screen.getAllByLabelText(label)[0] as Element, {
    target: { value },
  });

/** What the tests don't have: a size, for a calendar of 500 x 1400 px */
function giveSize(): void {
  const box = { x: 0, y: 0, left: 0, top: 0, width: 500, height: 1400 };
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(box as DOMRect);
}
/** The middle of a day, and the height of an hour like 14.5 */
const at = (day: number, hour: number): MouseEventInit => ({
  clientX: day * 100 + 50,
  clientY: (hour - 8) * 100,
});
const [MONDAY, TUESDAY, THURSDAY] = [0, 1, 3];

/** Draws on the empty part of the calendar */
function draw(from: MouseEventInit, to: MouseEventInit): void {
  giveSize();
  // The test environment has no pointer events
  const send = (target: Element, type: string, init: MouseEventInit): void => {
    const event = new MouseEvent(type, { bubbles: true, ...init });
    Object.assign(event, { pointerId: 1, pointerType: 'mouse' });
    act(() => {
      target.dispatchEvent(event);
    });
  };
  document.elementFromPoint = (): null => null;
  const overlay = document.querySelector<HTMLElement>('.event-drag-overlay');
  if (overlay === null) throw new Error('Drawing is off');
  overlay.setPointerCapture = (): void => undefined;
  overlay.hasPointerCapture = (): boolean => false;
  send(document.querySelector('.Calendar') as Element, 'pointerdown', from);
  send(overlay, 'pointermove', to);
  send(overlay, 'pointerup', to);
}

/** Moves an event on the calendar */
function drag(name: string, from: MouseEventInit, to: MouseEventInit): void {
  giveSize();
  const block = Array.from(document.querySelectorAll('.meeting')).find(
    ({ textContent }) => textContent?.includes(name)
  );
  fireEvent.mouseDown(block as Element, from);
  fireEvent.mouseMove(document, to);
  fireEvent.mouseUp(document);
}

describe('events in the list', () => {
  beforeEach(() => {
    render(<Page />);
  });

  it('are added next to the others, on all of their days', () => {
    fireEvent.change(screen.getByPlaceholderText('Event Name'), {
      target: { value: 'Choir' },
    });
    click(screen.getByLabelText('Tuesday'));
    click(screen.getByLabelText('Thursday'));
    fill('Start', '18:30');
    fill('End', '20:00');
    click(screen.getByText('Add'));
    const choir = {
      id: NEW_ID,
      name: 'Choir',
      period: { start: 18.5 * 60, end: 20 * 60 },
      days: ['T', 'R'],
    };
    expect(schedule.events).toEqual([GYM, WORK, choir]);
  });

  it('can be edited without changing the others', () => {
    click(screen.getAllByLabelText('Edit Event')[0] as Element);
    fill('End', '11:30');
    click(screen.getByText('Save'));
    expect(schedule.events).toEqual([
      { ...GYM, period: { start: TEN, end: TEN + 90 } },
      WORK,
    ]);
  });

  it('can have another color', () => {
    click(document.getElementById('1-color'));
    click(screen.getByLabelText('Dark red'));
    expect(schedule.colorMap).toEqual({ 1: '#9F0500', 2: '#222222' });
  });

  it('can be copied', () => {
    click(document.getElementById('1-duplicate'));
    expect(schedule.events).toEqual([GYM, WORK, { ...GYM, id: NEW_ID }]);
  });

  it('can be removed without removing the others', () => {
    click(document.getElementById('1-remove'));
    expect(schedule.events).toEqual([WORK]);
    expect(schedule.colorMap).toEqual({ 2: '#222222' });
  });
});

describe('events on the calendar', () => {
  beforeEach(() => {
    render(<Page />);
  });

  it('keep their days and length when they are moved', () => {
    drag('Gym', at(MONDAY, 10.1), at(TUESDAY, 12.1));
    expect(schedule.events).toEqual([
      { ...GYM, period: { start: 12 * 60, end: 12 * 60 + 45 } },
      WORK,
    ]);
  });

  it.each([
    ['down', 9, 11.5],
    ['up', 11.5, 9],
  ])('can be drawn from the top %s', (_, from, to) => {
    draw(at(THURSDAY, from), at(THURSDAY, to));
    const [gym, work, drawn, ...others] = schedule.events;
    expect([gym, work, others]).toEqual([GYM, WORK, []]);
    expect(drawn).toMatchObject({
      id: NEW_ID,
      period: { start: 9 * 60, end: 11.5 * 60 },
      days: ['R'],
    });
  });

  it('are not added by a click', () => {
    draw(at(THURSDAY, 9), at(THURSDAY, 9));
    expect(schedule.events).toEqual([GYM, WORK]);
  });
});
