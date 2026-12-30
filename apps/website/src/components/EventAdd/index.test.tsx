import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import EventAdd from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';

const patchSchedule = jest.fn();

function renderForm(): { start: HTMLElement; end: HTMLElement } {
  const value = [
    { events: [], colorMap: {} },
    { patchSchedule },
  ] as unknown as ScheduleContextValue;
  const { container } = render(
    <ScheduleContext.Provider value={value}>
      <EventAdd />
    </ScheduleContext.Provider>
  );
  const [start, end] = Array.from(
    container.querySelectorAll<HTMLElement>('input[type=time]')
  );
  return { start: start as HTMLElement, end: end as HTMLElement };
}

const fill = (input: HTMLElement, value: string): boolean =>
  fireEvent.change(input, { target: { value } });
const getError = (): string | undefined =>
  screen.queryByRole('alert')?.textContent ?? undefined;

const OUT_OF_RANGE = 'Event must be between 08:00 AM and 10:00 PM.';
const WRONG_ORDER = 'Start time must be before end time.';

describe('EventAdd', () => {
  it('has no complaints while the times are only partly filled in', () => {
    const { start, end } = renderForm();
    fill(end, '11:00');
    expect(getError()).toBeUndefined();
    fill(start, '10:00');
    expect(getError()).toBeUndefined();
    // Typing a new hour empties the input for a moment
    fill(start, '');
    expect(getError()).toBeUndefined();
  });

  it.each([
    ['07:00', '', OUT_OF_RANGE],
    ['', '22:30', OUT_OF_RANGE],
    ['23:00', '', OUT_OF_RANGE],
    ['12:00', '11:00', WRONG_ORDER],
    ['11:00', '11:00', WRONG_ORDER],
    ['08:00', '22:00', undefined],
  ])('checks the times "%s" to "%s"', (from, to, error) => {
    const { start, end } = renderForm();
    fill(start, from);
    fill(end, to);
    expect(getError()).toBe(error);
  });

  it('adds an event once everything is filled in', () => {
    const { start, end } = renderForm();
    fill(end, '11:00');
    fill(start, '10:00');
    fireEvent.click(screen.getByText('M'));
    fireEvent.click(screen.getByText('Add'));
    expect(patchSchedule).not.toHaveBeenCalled();

    fill(screen.getByPlaceholderText('Event Name'), 'Gym');
    fireEvent.click(screen.getByText('Add'));
    expect(patchSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [
          expect.objectContaining({
            name: 'Gym',
            days: ['M'],
            period: { start: 600, end: 660 },
          }),
        ],
      })
    );
  });

  it('can be used with Enter', () => {
    patchSchedule.mockClear();
    const { start, end } = renderForm();
    const name = screen.getByPlaceholderText('Event Name');
    // This is `false` if the browser doesn't also send the form, which would
    // open the page again
    const pressEnter = (): boolean => fireEvent.keyDown(name, { key: 'Enter' });
    fill(name, 'Gym');
    fill(start, '10:00');
    fireEvent.click(screen.getByText('M'));
    expect(pressEnter()).toBe(false);
    expect(patchSchedule).not.toHaveBeenCalled();

    fill(end, '11:00');
    expect(pressEnter()).toBe(false);
    expect(patchSchedule).toHaveBeenCalledTimes(1);
  });

  it('says which day each button is for, and if it was chosen', () => {
    renderForm();
    const thursday = screen.getByRole('button', { name: 'Thursday' });
    expect(thursday.textContent).toBe('R');
    expect(thursday.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(thursday);
    expect(thursday.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(thursday);
    expect(thursday.getAttribute('aria-pressed')).toBe('false');
  });

  it('marks the times that are still empty', () => {
    const { start, end } = renderForm();
    fill(start, '10:00');
    expect(start.className).toBe('');
    expect(end.className).toBe('empty');
  });

  it('has a name for every field', () => {
    const { start, end } = renderForm();
    expect(screen.getByLabelText('Start')).toBe(start);
    expect(screen.getByLabelText('End')).toBe(end);
  });
});
