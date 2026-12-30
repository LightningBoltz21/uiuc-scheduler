import React, { useContext, useMemo } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Scheduler from '.';
import {
  AccountContext,
  FriendContext,
  FriendContextValue,
  FriendsStatusContext,
  ScheduleContext,
  ScheduleContextValue,
  SignedIn,
} from '../../contexts';
import { COMPARE_STORAGE_KEY } from '../../data/hooks/useCompareStateFromStorage';
import { defaultSchedule } from '../../data/types';
import { sleep } from '../../utils/misc';

// Accepts an invite, and then answers whether to share something back

type ModalProps = { show: boolean; onHide: () => void };
jest.mock('..', () => ({
  Button: jest.requireActual<{ default: unknown }>('../Button').default,
  ComparisonPanel: jest.requireActual<{ default: unknown }>(
    '../ComparisonPanel'
  ).default,
  ComparisonContainer: jest.requireActual<{ default: unknown }>(
    '../ComparisonContainer'
  ).default,
  Calendar: (): null => null,
  CombinationContainer: (): null => null,
  CourseContainer: (): null => null,
}));
// These load the sign-in library
jest.mock('../LoginModal', () => (): null => null);
jest.mock(
  '../InvitationModal',
  () =>
    function MockInvitationModal(props: ModalProps): React.ReactNode {
      const { show, onHide } = props;
      return (
        show && (
          <button type="button" onClick={onHide}>
            Share dialog
          </button>
        )
      );
    }
);
// Working out where they go takes most of the time in tests
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const plan = (name: string): unknown => ({ name, schedule: defaultSchedule });
const friends = [
  {
    friends: {
      alma: {
        name: 'Alma',
        email: 'alma@example.com',
        versions: { alma1: plan('First plan'), alma2: plan('Second plan') },
      },
      ben: {
        name: 'Ben',
        email: 'ben@example.com',
        versions: { ben1: plan("Ben's plan") },
      },
    },
  },
  {},
] as unknown as FriendContextValue;
const account = { type: 'signedIn', id: 'me' } as SignedIn;
const accepted = { email: 'alma@example.com', status: 'Accepted' } as const;

/** @param shared Which of my schedules Alma can see already */
function Page({ shared }: { shared: string[] }): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        currentVersion: 'mine',
        allVersionNames: [
          { id: 'mine', name: 'My plan' },
          { id: 'backup', name: 'My backup' },
        ],
        allFriends: Object.fromEntries(
          shared.map((id) => [id, { alma: accepted }])
        ),
      },
      { ...setters, patchSchedule: (): void => undefined },
    ],
    [state, setters, shared]
  );
  return (
    <AccountContext.Provider value={account}>
      <ScheduleContext.Provider value={value}>
        <FriendsStatusContext.Provider value="loaded">
          <FriendContext.Provider value={friends}>
            <Scheduler />
          </FriendContext.Provider>
        </FriendsStatusContext.Provider>
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
}

const ACCEPTED = '/?inviteId=1&status=success&email=alma@example.com';
const openSite = (
  shared: string[] = [],
  address = '/'
): ReturnType<typeof render> =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Page shared={shared} />
    </MemoryRouter>
  );
/** The friends that the panel asks about */
const getQuestions = (): (string | undefined)[] =>
  Array.from(document.querySelectorAll('.shareback-panel strong')).map(
    (name) => name.textContent?.split("'")[0]
  );
const answer = (button: string): void => {
  const [first] = screen.getAllByText(button, { selector: 'button' });
  fireEvent.click(first as Element);
};
/** The popup is gone once its animation is over */
const waitForPopup = (): Promise<void> => act(() => sleep({ amount_ms: 250 }));

beforeEach(() => {
  localStorage.clear();
});

describe('accepting an invite', () => {
  it('says what both people share', () => {
    openSite(['backup'], ACCEPTED);
    const lines = Array.from(
      document.querySelectorAll('.invitation-accept-modal-content .sub-heading')
    ).map((line) => line.textContent);
    expect(lines).toEqual([
      "You will now be able to see alma@example.com's schedule!",
      'Schedules Alma has shared with you: First plan, Second plan',
      'Schedules you have shared with Alma: My backup',
    ]);
  });

  it('can share something back right away', async () => {
    openSite([], ACCEPTED);
    answer('Share Back');
    screen.getByText('Share dialog');
    // The panel opens too, but doesn't ask the same again
    expect(getQuestions()).toEqual(['Ben']);
    await waitForPopup();
    expect(screen.queryByText(/You have successfully added/)).toBeNull();
    fireEvent.click(screen.getByText('Share dialog'));
    expect(screen.queryByText('Share dialog')).toBeNull();
  });

  it('can share something back later', () => {
    openSite([], ACCEPTED);
    answer('No');
    expect(screen.queryByText('Share dialog')).toBeNull();
    expect(getQuestions()).toEqual(['Alma', 'Ben']);
  });

  it("doesn't ask when the friend can see everything already", () => {
    openSite(['mine', 'backup'], ACCEPTED);
    screen.getByText(/You have successfully added/);
    expect(screen.queryByText('Share Back')).toBeNull();
    fireEvent.click(screen.getByLabelText('Close'));
    expect(getQuestions()).toEqual(['Ben']);
  });
});

describe('the question in the panel', () => {
  beforeEach(() => {
    localStorage.setItem(COMPARE_STORAGE_KEY, 'true');
  });

  it.each([
    ['Share', true],
    ["Don't Share", false],
  ])('is only asked until the answer is "%s"', (button, opensDialog) => {
    const { unmount } = openSite();
    expect(getQuestions()).toEqual(['Alma', 'Ben']);
    answer(button);
    expect(screen.queryByText('Share dialog') !== null).toBe(opensDialog);
    expect(getQuestions()).toEqual(['Ben']);

    // Also not on the next visit
    unmount();
    openSite();
    expect(getQuestions()).toEqual(['Ben']);
  });
});
