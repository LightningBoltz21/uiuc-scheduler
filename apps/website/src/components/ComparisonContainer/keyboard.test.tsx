import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import ComparisonContainer from '.';
import {
  FriendContext,
  FriendContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import { defaultSchedule } from '../../data/types';

// This loads the sign-in library and isn't used here
jest.mock('../InvitationModal', () => (): null => null);
// Working out where they go takes most of the time in tests
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));

const friends = [
  {
    friends: {
      alma: {
        name: 'Alma',
        email: 'alma@example.com',
        versions: { plan: { name: 'Her plan', schedule: defaultSchedule } },
      },
    },
  },
  {},
] as unknown as FriendContextValue;

const handleCompareSchedules = jest.fn();

function TestPanel(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [name, setName] = useState('Primary');
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        currentVersion: 'mine',
        allVersionNames: [{ id: 'mine', name }],
        colorMap: { mine: '#111111', alma: '#222222', plan: '#333333' },
      },
      { ...setters, renameVersion: (_, newName): void => setName(newName) },
    ],
    [state, setters, name]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <FriendContext.Provider value={friends}>
        <ComparisonContainer
          handleCompareSchedules={handleCompareSchedules}
          pinnedSchedules={['mine']}
          shareBackRemount={0}
        />
      </FriendContext.Provider>
    </ScheduleContext.Provider>
  );
}

const press = (key: string): void => {
  act(() => {
    fireEvent.keyDown(document.activeElement as Element, { key });
  });
};
const focus = (role: string, name: string): void => {
  act(() => screen.getByRole(role, { name }).focus());
};

describe('the compared schedules with the keyboard', () => {
  beforeEach(() => {
    render(<TestPanel />);
  });

  it('can be shown and hidden', () => {
    screen.getByRole('checkbox', { name: 'Primary', checked: true });
    focus('checkbox', 'Her plan');
    press(' ');
    screen.getByRole('checkbox', { name: 'Her plan', checked: true });
    expect(handleCompareSchedules).toHaveBeenLastCalledWith(
      undefined,
      ['mine', 'plan'],
      undefined
    );
    press('Enter');
    screen.getByRole('checkbox', { name: 'Her plan', checked: false });
  });

  it('can be renamed, and keeps its place', () => {
    focus('button', 'Edit: Primary');
    press('Enter');
    fireEvent.change(document.activeElement as Element, {
      target: { value: 'Plan B' },
    });
    press('Enter');
    const button = screen.getByRole('button', { name: 'Edit: Plan B' });
    expect(document.activeElement).toBe(button);

    press('Enter');
    expect(document.activeElement).not.toBe(button);
    press('Escape');
    expect(document.activeElement).toBe(button);
  });

  it('can be removed from the list', () => {
    focus('button', 'Remove: Her plan');
    press('Enter');
    screen.getByText('Remove Schedule');
  });
});
