import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Calendar from '../Calendar';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { defaultSchedule, Schedule, ScheduleVersion } from '../../data/types';
import { Event } from '../../types';

// Events can only be dragged with a mouse
jest.mock('../../hooks/useMedia', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const TEN = 10 * 60;
const TWO = 14 * 60;

const makeEvent = (start: number, days = ['M']): Event => ({
  id: '1',
  name: 'Work',
  period: { start, end: start + 60 },
  days,
});

let patchSchedule: (patch: Partial<Schedule>) => void;
let events: readonly unknown[];

/** The calendar, comparing the current schedule with a copy of it */
function TestCalendar({
  copy,
  compare = true,
}: {
  copy?: Event;
  compare?: boolean;
}): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [schedule, setSchedule] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    events: [makeEvent(TEN)],
    colorMap: { mine: '#333333', copy: '#333333', 1: '#333333' },
  });
  patchSchedule = (patch): void => setSchedule({ ...schedule, ...patch });
  events = schedule.events;

  const value = useMemo<ScheduleContextValue>(() => {
    const makeVersion = (name: string, own: Schedule): ScheduleVersion => ({
      name,
      friends: {},
      createdAt: '',
      schedule: own,
    });
    const versions = {
      mine: makeVersion('Primary', schedule),
      ...(copy && {
        copy: makeVersion('Copy', { ...schedule, events: [copy] }),
      }),
    };
    return [
      { ...state, ...schedule, versions, currentVersion: 'mine' },
      { ...setters, patchSchedule },
    ];
  }, [state, setters, schedule, copy]);

  return (
    <ScheduleContext.Provider value={value}>
      <Calendar
        overlayCrns={[]}
        compare={compare}
        pinnedFriendSchedules={copy ? ['copy'] : ['mine']}
      />
    </ScheduleContext.Provider>
  );
}

function click(): void {
  const block = screen.getByText(/Work/);
  fireEvent.mouseDown(block);
  fireEvent.mouseUp(document);
  fireEvent.click(block);
}

/** Moves the mouse while holding a button, on a calendar of 500 x 1400 px */
function drag(from: MouseEventInit, to: MouseEventInit): void {
  // Elements have no size in tests
  const box = { x: 0, y: 0, width: 500, height: 1400 } as DOMRect;
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(box);
  fireEvent.mouseDown(screen.getByText(/Work/), from);
  fireEvent.mouseMove(document, to);
  fireEvent.mouseUp(document);
}

describe('EventBlocks', () => {
  // An hour is 100 px, so the event is at 200 px
  it.each([
    ['top', 205],
    ['middle', 250],
    ['bottom', 295],
  ])('moves an event that is dragged by its %s', (_, clientY) => {
    render(<TestCalendar compare={false} />);
    const from = { clientX: 50, clientY };
    drag(from, { clientX: 150, clientY });
    expect(events).toEqual([makeEvent(TEN, ['T'])]);
  });

  it('moves an event to another time', () => {
    render(<TestCalendar compare={false} />);
    drag({ clientX: 50, clientY: 210 }, { clientX: 50, clientY: 610 });
    expect(events).toEqual([makeEvent(TWO)]);
  });

  it("doesn't move an event when the mouse shakes during a click", () => {
    render(<TestCalendar compare={false} />);
    drag({ clientX: 50, clientY: 205 }, { clientX: 51, clientY: 208 });
    expect(events).toEqual([makeEvent(TEN)]);
  });

  it.each([
    ['the right button', { button: 2 }],
    ['Ctrl, which is a right-click on a Mac', { ctrlKey: true }],
  ])("doesn't move an event with %s", (_, init) => {
    render(<TestCalendar compare={false} />);
    const from = { clientX: 50, clientY: 205, ...init };
    drag(from, { clientX: 150, clientY: 605 });
    expect(events).toEqual([makeEvent(TEN)]);
  });

  it("doesn't change an event when its copy is clicked", () => {
    render(<TestCalendar copy={makeEvent(TWO, ['F'])} />);
    click();
    expect(events).toEqual([makeEvent(TEN)]);
  });

  it("doesn't undo an edit when the event is clicked", () => {
    render(<TestCalendar />);
    act(() => patchSchedule({ events: [makeEvent(TWO, ['F'])] }));
    click();
    expect(events).toEqual([makeEvent(TWO, ['F'])]);
  });
});
