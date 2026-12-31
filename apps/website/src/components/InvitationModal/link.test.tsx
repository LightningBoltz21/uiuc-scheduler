import React, { useContext, useMemo } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import { InvitationModalContent } from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { AccountContext, SignedIn } from '../../contexts/account';
import { disableLogging } from '../../utils/tests';

const account = {
  type: 'signedIn',
  id: 'me',
  getToken: () => Promise.resolve('token'),
} as SignedIn;

jest.mock('copy-to-clipboard', () => jest.fn());

function TestModal(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        currentVersion: 'v1',
        allVersionNames: [{ id: 'v1', name: 'Primary' }],
        allFriends: {},
      },
      setters,
    ],
    [state, setters]
  );
  return (
    <AccountContext.Provider value={account}>
      <ScheduleContext.Provider value={value}>
        <InvitationModalContent />
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
}

// It's disabled while it's loading
const enabledButton = async (name: string): Promise<HTMLElement> => {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toHaveProperty('disabled', false));
  return button;
};

const ERROR = /^Could not create the link/;

describe('creating a link', () => {
  it('wakes the server as soon as the window opens', () => {
    const fetch = jest.fn().mockResolvedValue({});
    window.fetch = fetch;
    render(<TestModal />);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/createFriendInvitationLink$/),
      { method: 'HEAD', mode: 'no-cors' }
    );
  });

  it('says what to do if it fails, until it works', async () => {
    disableLogging();
    const post = jest
      .spyOn(axios, 'post')
      .mockRejectedValue(new Error('Network Error'));
    render(<TestModal />);
    fireEvent.click(await enabledButton('Share with link'));
    const retry = await enabledButton('Try again');
    screen.getByText(ERROR);

    post.mockResolvedValue({ data: { link: 'https://example.com' } });
    fireEvent.click(retry);
    // A second click would make another link
    expect(retry).toHaveProperty('disabled', true);
    await screen.findByText('Link copied!');
    expect(screen.queryByText(ERROR)).toBeNull();
  });
});
