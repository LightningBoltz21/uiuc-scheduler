import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import InvitationAcceptModal from './InvitationAcceptModal';
import {
  FriendContext,
  FriendContextValue,
  FriendsStatus,
  FriendsStatusContext,
} from '../../contexts';

// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);

const setters: FriendContextValue[1] = {
  updateFriendTermData: () => undefined,
  updateFriendInfo: () => undefined,
  renameFriend: () => undefined,
};
const NO_FRIENDS: FriendContextValue = [{ friends: {} }, setters];
const ONE_FRIEND = [
  {
    friends: {
      friend: {
        name: 'Alma',
        email: 'alma@example.com',
        versions: { theirs: { name: 'Their plan', schedule: {} } },
      },
    },
  },
  setters,
] as unknown as FriendContextValue;

const handleClose = jest.fn();
const popup = (
  status: FriendsStatus,
  friends: FriendContextValue
): React.ReactElement => (
  <MemoryRouter
    initialEntries={['/?inviteId=1&status=success&email=alma@example.com']}
  >
    <FriendsStatusContext.Provider value={status}>
      <FriendContext.Provider value={friends}>
        <InvitationAcceptModal
          onClose={handleClose}
          setShareBackRemount={(): void => undefined}
        />
      </FriendContext.Provider>
    </FriendsStatusContext.Provider>
  </MemoryRouter>
);

const TITLE = /You have successfully added a new schedule/;

describe('InvitationAcceptModal', () => {
  it('waits for the friend to load, then names them', async () => {
    const { rerender } = render(popup('loading', NO_FRIENDS));
    expect(screen.queryByText(TITLE)).toBeNull();

    rerender(popup('loaded', ONE_FRIEND));
    await screen.findByText(TITLE);
    screen.getByText(/Schedules Alma has shared with you/);
    screen.getByText('Their plan');

    fireEvent.click(screen.getByLabelText('Close'));
    expect(handleClose.mock.calls).toEqual([[['theirs']]]);
  });

  it('still opens when the friends could not be loaded', async () => {
    render(popup('error', NO_FRIENDS));
    await screen.findByText(TITLE);
  });
});
