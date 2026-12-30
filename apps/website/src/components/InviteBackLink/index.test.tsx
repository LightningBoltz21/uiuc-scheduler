import React from 'react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import axios from 'axios';

import InviteBackLink from '.';

jest.mock('../../data/hooks/useFirebaseAuth', () => ({
  __esModule: true,
  default: (): unknown => ({
    type: 'loaded',
    result: { type: 'signedIn', getToken: () => Promise.resolve('token') },
  }),
}));

/** What `InvitationAcceptModal` gets to see */
function Result(): React.ReactElement {
  const [params] = useSearchParams();
  return <p>{JSON.stringify(Object.fromEntries(params.entries()))}</p>;
}

async function openInvite(): Promise<Record<string, string>> {
  render(
    <MemoryRouter initialEntries={['/invite/abc']}>
      <Routes>
        <Route path="/" element={<Result />} />
        <Route path="/invite/:id" element={<InviteBackLink />} />
      </Routes>
    </MemoryRouter>
  );
  const result = await screen.findByText(/inviteId/);
  return JSON.parse(result.textContent ?? '') as Record<string, string>;
}

describe('InviteBackLink', () => {
  it('passes on who shared their schedule', async () => {
    jest.spyOn(axios, 'post').mockResolvedValue({
      data: { email: 'alma+uiuc@example.com', term: '202702' },
    });
    expect(await openInvite()).toEqual({
      email: 'alma+uiuc@example.com',
      term: '202702',
      status: 'success',
      inviteId: 'abc',
    });
  });

  it('passes on why an invite failed', async () => {
    jest.spyOn(axios, 'post').mockRejectedValue({
      response: { data: { message: 'invite-expired' } },
    });
    expect((await openInvite())['status']).toBe('invite-expired');
  });

  it.each([
    ['the connection drops', new Error('Network Error')],
    ['the server crashes', { response: { data: 'Internal Server Error' } }],
  ])('still says that it failed if %s', async (_, error) => {
    jest.spyOn(axios, 'post').mockRejectedValue(error);
    // Without a status, the popup never opens
    expect((await openInvite())['status']).not.toBe('');
  });
});
