import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  AccountContext,
  AccountContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import ComparisonPanel from '.';

jest.mock('..', () => ({
  CombinationContainer: (): null => null,
  ComparisonContainer: (): null => null,
}));
// These load the sign-in library
jest.mock('../LoginModal', () => ({
  __esModule: true,
  default: ({ show }: { show: boolean }): React.ReactElement | null =>
    show ? <p>Please sign in</p> : null,
}));
jest.mock('../InvitationModal', () => (): null => null);

const renderWith = (
  type: 'signedIn' | 'signedOut',
  expanded = true
): jest.Mock => {
  const handleCompareSchedules = jest.fn();
  render(
    <AccountContext.Provider value={{ type } as AccountContextValue}>
      <ScheduleContext.Provider value={[{}, {}] as ScheduleContextValue}>
        <ComparisonPanel
          handleCompareSchedules={handleCompareSchedules}
          pinnedSchedules={[]}
          compare={false}
          expanded={expanded}
          shareBackRemount={0}
        />
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
  return handleCompareSchedules;
};

describe('the side panel', () => {
  it.each([
    [true, 'Collapse'],
    [false, 'Expand for More Options'],
  ])('opens and closes with the keyboard (open: %s)', (expanded, name) => {
    const handleCompareSchedules = renderWith('signedIn', expanded);
    const handle = screen.getByRole('button', { name, expanded });
    expect(handle.tabIndex).toBe(0);

    fireEvent.keyDown(handle, { key: 'Tab' });
    expect(handleCompareSchedules).not.toHaveBeenCalled();
    fireEvent.keyDown(handle, { key: 'Enter' });
    expect(handleCompareSchedules.mock.calls).toEqual([
      [undefined, undefined, undefined, !expanded],
    ]);
  });

  it('turns on comparing', () => {
    const handleCompareSchedules = renderWith('signedIn');
    fireEvent.click(screen.getByRole('switch', { name: 'Compare Schedules' }));
    expect(handleCompareSchedules.mock.calls).toEqual([
      [true, undefined, undefined],
    ]);
  });

  it('stays off and asks to sign in when signed out', () => {
    const handleCompareSchedules = renderWith('signedOut');
    const compare = screen.getByRole('switch', { name: 'Compare Schedules' });
    fireEvent.click(compare);

    screen.getByText('Please sign in');
    expect((compare as HTMLInputElement).checked).toBe(false);
    expect(handleCompareSchedules).not.toHaveBeenCalled();
  });
});
