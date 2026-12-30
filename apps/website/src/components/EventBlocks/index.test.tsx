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

describe('EventBlocks', () => {
  it('moves an event that is dragged', () => {
    render(<TestCalendar compare={false} />);
    // Elements have no size in tests
    const box = { x: 0, y: 0, width: 500, height: 1400 } as DOMRect;
    jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(box);
    fireEvent.mouseDown(screen.getByText(/Work/));
    fireEvent(
      document,
      Object.assign(new MouseEvent('mousemove'), { pageX: 150, pageY: 600 })
    );
    fireEvent.mouseUp(document);
    // 600 of 1400 pixels is 6 of the 14 hours after 8 am
    expect(events).toEqual([makeEvent(TWO, ['T'])]);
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
