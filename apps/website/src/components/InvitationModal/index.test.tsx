import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import { InvitationModalContent } from '.';
import { AccountContext, SignedIn } from '../../contexts/account';

jest.mock('copy-to-clipboard', () => (): boolean => true);

const YEAR = 365 * 24 * 3600;

/** Clicks "Share with link", and gets what was sent to the server */
async function shareWithLink(): Promise<Record<string, unknown>> {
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
  // It can't be clicked for a moment, because it shows a spinner first
  const button = screen.getByText('Share with link').closest('button');
  await waitFor(() => expect(button?.disabled).toBe(false));
  button?.click();
  await screen.findByText('Link copied!');

  return JSON.parse(
    String(post.mock.calls[0]?.[1]).replace('data=', '')
  ) as Record<string, unknown>;
}

it('makes links that never expire unless you pick something else', async () => {
  const { validFor } = await shareWithLink();
  screen.getByText('Never');
  // A year is not never
  expect(validFor).toBeGreaterThan(50 * YEAR);
});

it.each([
  ['/', 'the normal address'],
  ['/#/', 'after closing a popup'],
  // Facebook, Instagram and others add this to every link
  ['/?fbclid=abc#/', 'after opening an invite from Facebook'],
  ['/?utm_source=x', 'after opening a link with a tracking code'],
])('makes links that open the invite from %s (%s)', async (address) => {
  window.history.replaceState(null, '', address);
  const { redirectURL } = await shareWithLink();
  // The server adds this
  const link = new URL(`${String(redirectURL)}#/invite/123`);
  expect(link.hash).toBe('#/invite/123');
  expect(link.origin + link.pathname).toBe('http://localhost/');
});
