import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import { InvitationModalContent } from '.';
import { AccountContext, SignedIn } from '../../contexts/account';

jest.mock('copy-to-clipboard', () => (): boolean => true);

const YEAR = 365 * 24 * 3600;

it('makes links that never expire unless you pick something else', async () => {
  const post = jest.spyOn(axios, 'post');
  post.mockResolvedValue({ data: { link: 'link' } });
  const account = {
    type: 'signedIn',
    getToken: () => Promise.resolve('token'),
  } as SignedIn;
  render(
    <AccountContext.Provider value={account}>
      <InvitationModalContent />
    </AccountContext.Provider>
  );
  screen.getByText('Never');
  // It can't be clicked for a moment, because it shows a spinner first
  const button = screen.getByText('Share with link').closest('button');
  await waitFor(() => expect(button?.disabled).toBe(false));
  button?.click();
  await screen.findByText('Link copied!');

  const { validFor } = JSON.parse(
    String(post.mock.calls[0]?.[1]).replace('data=', '')
  ) as { validFor: number };
  // A year is not never
  expect(validFor).toBeGreaterThan(50 * YEAR);
});
