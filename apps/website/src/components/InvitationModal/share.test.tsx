import React, { useContext, useMemo } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import axios from 'axios';

import { InvitationModalContent } from '.';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { AccountContext, SignedIn } from '../../contexts/account';

// Checks who gets to see which schedules, and for how long

const mockCopied: string[] = [];
jest.mock('copy-to-clipboard', () => (text: string): boolean => {
  mockCopied.push(text);
  return true;
});
// Working out where they go takes most of the time in tests
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));

const account = {
  type: 'signedIn',
  id: 'me',
  getToken: () => Promise.resolve('my token'),
} as SignedIn;
const BEN = { email: 'ben@example.com', status: 'Accepted' } as const;
const ALMA = { email: 'alma@example.com', status: 'Pending' } as const;

function TestModal(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        term: '202708',
        currentVersion: 'v2',
        allVersionNames: ['One', 'Two', 'Three', 'Four'].map((name, i) => ({
          id: `v${i + 1}`,
          name,
        })),
        allFriends: { v1: { ben: BEN }, v3: { ben: BEN, alma: ALMA } },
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

/** The addresses and contents of what was sent to the server */
let sent: [address: string, data: unknown][] = [];

const getSchedule = (name: string): Element =>
  screen.getByText(name, { selector: '.checkbox-label' });
async function shareWithLink(): Promise<void> {
  const button = screen.getByText('Share with link').closest('button');
  // It shows a spinner for a moment after each change
  await waitFor(() => expect(button?.disabled).toBe(false));
  fireEvent.click(button as Element);
  await screen.findByText('Link copied!');
}

beforeEach(() => {
  sent = [];
  mockCopied.length = 0;
  jest.spyOn(axios, 'post').mockImplementation((url, body) => {
    const data = JSON.parse(String(body).replace('data=', '')) as unknown;
    sent.push([url.replace(/^.*\//, ''), data]);
    return Promise.resolve({ data: { link: 'https://example.com/new-link' } });
  });
  render(<TestModal />);
});

describe('a link', () => {
  const invitation = {
    IDToken: 'my token',
    term: '202708',
    versions: ['v2'],
    redirectURL: 'http://localhost/',
  };

  it('only shares the open schedule, unless others are chosen', async () => {
    await shareWithLink();
    expect(sent).toMatchObject([['createFriendInvitationLink', invitation]]);
    expect(mockCopied).toEqual(['https://example.com/new-link']);
  });

  it('shares the schedules that are chosen', async () => {
    fireEvent.click(getSchedule('Three'));
    fireEvent.click(screen.getByText('Other'));
    fireEvent.click(getSchedule('Four'));
    fireEvent.click(getSchedule('Two'));
    await shareWithLink();
    expect(sent).toMatchObject([
      ['createFriendInvitationLink', { ...invitation, versions: ['v3', 'v4'] }],
    ]);
  });

  it('always shares something', async () => {
    fireEvent.click(getSchedule('Two'));
    await shareWithLink();
    expect(sent).toMatchObject([['createFriendInvitationLink', invitation]]);
  });

  it('stops working after the chosen time', async () => {
    fireEvent.click(screen.getByText('Never'));
    fireEvent.click(screen.getByText('1 day'));
    await shareWithLink();
    const validFor = 24 * 60 * 60;
    expect(sent).toMatchObject([
      ['createFriendInvitationLink', { ...invitation, validFor }],
    ]);
  });
});

it('takes one schedule away from one friend', async () => {
  const [, remove] = screen.getAllByLabelText('Remove ben@example.com');
  fireEvent.click(remove as Element);
  expect(screen.getByText('Three', { selector: 'b' })).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByText('Remove', { selector: 'button' }));
    await Promise.resolve();
  });
  expect(sent).toEqual([
    [
      'deleteSharedSchedule',
      {
        IDToken: 'my token',
        peerUserId: 'ben',
        term: '202708',
        versions: ['v3'],
        // Mine, and not one that Ben shared with me
        owner: true,
      },
    ],
  ]);
});
