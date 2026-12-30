import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  FriendContext,
  FriendContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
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

jest.mock('..', () => ({
  Button: (): null => null,
  Calendar: (): null => null,
  CombinationContainer: (): null => null,
  CourseContainer: (): null => null,
  ComparisonPanel: MockComparisonPanel,
}));
// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);
// The desktop layout
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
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

const renderWith = (chosenLastTime: string[], url = '/'): void => {
  localStorage.clear();
  localStorage.setItem(
    'compare-panel-state-pinnedSchedules',
    JSON.stringify(chosenLastTime)
  );
  render(
    <MemoryRouter initialEntries={[url]}>
      <ScheduleContext.Provider value={schedule}>
        <FriendContext.Provider value={friend}>
          <Scheduler />
        </FriendContext.Provider>
      </ScheduleContext.Provider>
    </MemoryRouter>
  );
};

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
});
