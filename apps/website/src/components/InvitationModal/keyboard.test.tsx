import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import InvitationModal from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';

const NAMES = ['Primary', 'Backup', 'Third', 'Fourth', 'Fifth'];

function TestModal(): React.ReactElement {
  const [show, setShow] = useState(true);
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        currentVersion: 'Primary',
        allVersionNames: NAMES.map((name) => ({ id: name, name })),
        allFriends: {},
      },
      setters,
    ],
    [state, setters]
  );
  return (
    <ScheduleContext.Provider value={value}>
      <InvitationModal show={show} onHide={(): void => setShow(false)} />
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
const checked = (): (string | null)[] =>
  screen
    .getAllByRole('checkbox', { checked: true })
    .map((checkbox) => checkbox.textContent);

describe('the share dialog with the keyboard', () => {
  beforeEach(() => {
    render(<TestModal />);
  });

  it('can choose which schedules to share', () => {
    expect(checked()).toEqual(['Primary']);
    focus('checkbox', 'Backup');
    press(' ');
    expect(checked()).toEqual(['Primary', 'Backup']);
    focus('checkbox', 'Primary');
    press('Enter');
    expect(checked()).toEqual(['Backup']);
  });

  it('can choose the schedules in "Other"', () => {
    focus('button', 'Other');
    press('Enter');
    focus('checkbox', 'Fourth');
    press(' ');
    // It stays open, to choose more than one
    focus('checkbox', 'Fifth');
    press(' ');
    expect(checked()).toEqual(['Primary', 'Fourth', 'Fifth']);

    focus('checkbox', 'Backup');
    expect(screen.queryByRole('checkbox', { name: 'Fifth' })).toBeNull();
  });

  it('can choose when the link expires', () => {
    focus('button', 'Link expires: Never');
    press('Enter');
    press('ArrowDown');
    expect(document.activeElement?.textContent).toBe('1 week');
    press('Enter');
    const trigger = screen.getByRole('button', {
      name: 'Link expires: 1 week',
    });
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByText('1 hour')).toBeNull();
  });

  it('closes only the open list with Escape', () => {
    focus('button', 'Link expires: Never');
    press('Enter');
    press('Escape');
    expect(screen.queryByText('1 hour')).toBeNull();
    screen.getByText('Share Schedule');
  });
});
