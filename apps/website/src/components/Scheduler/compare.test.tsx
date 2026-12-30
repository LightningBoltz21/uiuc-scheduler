import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  AccountContext,
  AccountContextValue,
  FriendContext,
  FriendContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import type { ButtonProps } from '../Button';
import { COMPARE_STORAGE_KEY } from '../../data/hooks/useCompareStateFromStorage';
import Scheduler from '.';

type PanelProps = {
  handleCompareSchedules: (compare: boolean) => void;
  compare: boolean;
  pinnedSchedules: string[];
};
function MockComparisonPanel({
  handleCompareSchedules,
  compare,
  pinnedSchedules,
}: PanelProps): React.ReactElement {
  return (
    <button
      type="button"
      onClick={(): void => handleCompareSchedules(!compare)}
    >
      {compare ? `Comparing ${pinnedSchedules.join()}` : 'Compare'}
    </button>
  );
}

function MockCalendar({ compare }: { compare: boolean }): React.ReactElement {
  return <p>{compare ? 'Compared schedules' : 'My schedule'}</p>;
}

function MockButton({
  className,
  onClick,
  children,
}: ButtonProps): React.ReactElement {
  return (
    <button type="button" className={className} onClick={onClick as () => void}>
      {children}
    </button>
  );
}

jest.mock('..', () => ({
  Button: MockButton,
  Calendar: MockCalendar,
  CombinationContainer: (): null => null,
  CourseContainer: (): null => null,
  ComparisonPanel: MockComparisonPanel,
}));
// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);
let mockIsDesktop = true;
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => mockIsDesktop,
}));

const schedule = [
  {
    allFriends: {},
    allVersionNames: [
      { id: 'primary', name: 'Primary' },
      { id: 'backup', name: 'Backup' },
    ],
    currentVersion: 'backup',
  },
  { setTerm: (): void => undefined },
] as unknown as ScheduleContextValue;
const friend = [
  { friends: { sam: { name: 'Sam', email: '', versions: { sams: {} } } } },
  {},
] as unknown as FriendContextValue;

const signedIn = { type: 'signedIn' } as AccountContextValue;

const renderWith = (
  chosenLastTime: string[],
  url = '/',
  account = signedIn
): void => {
  localStorage.setItem(
    'compare-panel-state-pinnedSchedules',
    JSON.stringify(chosenLastTime)
  );
  render(
    <MemoryRouter initialEntries={[url]}>
      <ScheduleContext.Provider value={schedule}>
        <FriendContext.Provider value={friend}>
          <AccountContext.Provider value={account}>
            <Scheduler />
          </AccountContext.Provider>
        </FriendContext.Provider>
      </ScheduleContext.Provider>
    </MemoryRouter>
  );
};

beforeEach(() => {
  mockIsDesktop = true;
  localStorage.clear();
});

describe('comparing schedules', () => {
  it.each([
    ['backup', []],
    // This one can't be shown now, but it's kept for its own term
    ['fall,backup', ['fall']],
    ['primary', ['primary']],
    ['sams', ['sams']],
  ])('starts with %s if %j was chosen last time', (expected, chosen) => {
    renderWith(chosen);
    fireEvent.click(screen.getByText('Compare'));
    screen.getByText(`Comparing ${expected}`);
  });

  it('also starts with a schedule after accepting an invite', () => {
    renderWith([], '/?inviteId=1&status=success&email=sam@example.com');
    fireEvent.click(document.querySelector('.remove-close-button') as Element);
    screen.getByText('Comparing backup');
  });

  it('stays off without an account, which the switch needs', () => {
    const url = '/?inviteId=1&status=not-logged-in&email=none';
    renderWith([], url, { type: 'signedOut' });
    fireEvent.click(document.querySelector('.remove-close-button') as Element);
    screen.getByText('My schedule');
    screen.getByText('Compare');
  });

  it('is off while the window is too narrow for the switch', () => {
    localStorage.setItem(COMPARE_STORAGE_KEY, 'true');
    mockIsDesktop = false;
    renderWith(['sams']);
    fireEvent.click(screen.getByText('Calendar'));
    screen.getByText('My schedule');
    // It's on again once the window is wide enough
    expect(localStorage.getItem(COMPARE_STORAGE_KEY)).toBe('true');
  });
});
