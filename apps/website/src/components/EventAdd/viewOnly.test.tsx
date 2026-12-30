import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import EventAdd from '.';
import {
  IsViewOnlyContext,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';

describe('EventAdd while connecting to the account', () => {
  it('keeps the event until it can be added', () => {
    const patchSchedule = jest.fn();
    const value = [
      { events: [], colorMap: {} },
      { patchSchedule },
    ] as unknown as ScheduleContextValue;
    const page = (isViewOnly: boolean): React.ReactElement => (
      <IsViewOnlyContext.Provider value={isViewOnly}>
        <ScheduleContext.Provider value={value}>
          <EventAdd />
        </ScheduleContext.Provider>
      </IsViewOnlyContext.Provider>
    );
    const { rerender } = render(page(true));
    const fill = (input: HTMLElement, text: string): boolean =>
      fireEvent.change(input, { target: { value: text } });
    const name = screen.getByRole<HTMLInputElement>('textbox');
    fill(name, 'Gym');
    fill(screen.getByLabelText('Start'), '10:00');
    fill(screen.getByLabelText('End'), '11:00');
    fireEvent.click(screen.getByText('M'));
    fireEvent.click(screen.getByText('Add'));
    expect(patchSchedule).not.toHaveBeenCalled();
    expect(name.value).toBe('Gym');

    rerender(page(false));
    fireEvent.click(screen.getByText('Add'));
    expect(patchSchedule).toHaveBeenCalledTimes(1);
    expect(name.value).toBe('');
  });
});
