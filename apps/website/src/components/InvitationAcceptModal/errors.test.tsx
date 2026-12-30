import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';

import InvitationAcceptModal from './InvitationAcceptModal';

// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);

describe('InvitationAcceptModal', () => {
  it.each([
    ['accepting-self-schedule', /This link is for your friends/],
    // The connection was lost, so the same link still works
    ['unknown-error', /open the invite link again/],
    ['invite-expired', /ask the user for a new invite/],
  ])('says what to do after the error "%s"', async (status, advice) => {
    render(
      <MemoryRouter
        initialEntries={[`/?inviteId=1&status=${status}&email=none`]}
      >
        <InvitationAcceptModal
          onClose={(): void => undefined}
          setShareBackRemount={(): void => undefined}
        />
      </MemoryRouter>
    );
    expect(await screen.findByText(advice)).toBeTruthy();
  });
});
