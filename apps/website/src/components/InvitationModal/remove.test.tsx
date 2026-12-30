import React, { useContext, useMemo } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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

function TestModal(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        currentVersion: 'v1',
        allVersionNames: [{ id: 'v1', name: 'Primary' }],
        allFriends: {
          v1: { alma: { email: 'alma@example.com', status: 'Accepted' } },
        },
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

async function removeAlma(): Promise<void> {
  render(<TestModal />);
  fireEvent.click(document.querySelector('.button-remove') as Element);
  const question = document.querySelector('.remove-invitation-modal-content');
  expect(question?.textContent).toMatch(
    /schedule: Primary\?User: alma@example\.com/
  );
  // This also waits for the answer of the server
  await act(async () => {
    fireEvent.click(screen.getByText('Remove'));
    await Promise.resolve();
  });
}

const ERROR = /may still see/;

describe('removing access to a schedule', () => {
  it('says so if it fails', async () => {
    disableLogging();
    jest.spyOn(axios, 'post').mockRejectedValue(new Error('Network Error'));
    await removeAlma();
    expect(screen.getByText(ERROR).textContent).toContain('alma@example.com');
  });

  it('says nothing if it works', async () => {
    const post = jest.spyOn(axios, 'post').mockResolvedValue({});
    await removeAlma();
    expect(post).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(ERROR)).toBeNull();
  });
});
