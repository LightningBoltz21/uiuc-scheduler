import React from 'react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import InvitationAcceptModal from './InvitationAcceptModal';
import {
  AccountContext,
  AccountContextValue,
  IsViewOnlyContext,
} from '../../contexts';

function MockLoginModal({ show }: { show: boolean }): React.ReactElement {
  return <p>{show && 'Sign-in form'}</p>;
}

// These load the sign-in library
jest.mock('../LoginModal', () => MockLoginModal);
jest.mock('../InvitationModal', () => (): null => null);

const SIGNED_OUT: AccountContextValue = { type: 'signedOut' };
const SIGNED_IN = { type: 'signedIn', id: 'me' } as AccountContextValue;

function AcceptPage(): React.ReactElement {
  return <p>Accepting {useParams()['id']}</p>;
}

const page = (
  account: AccountContextValue,
  isViewOnly = false
): React.ReactElement => (
  <MemoryRouter
    initialEntries={['/?inviteId=abc&status=not-logged-in&email=none']}
  >
    <AccountContext.Provider value={account}>
      <IsViewOnlyContext.Provider value={isViewOnly}>
        <Routes>
          <Route
            path="/"
            element={
              <InvitationAcceptModal
                onClose={(): void => undefined}
                setShareBackRemount={(): void => undefined}
              />
            }
          />
          <Route path="/invite/:id" element={<AcceptPage />} />
        </Routes>
      </IsViewOnlyContext.Provider>
    </AccountContext.Provider>
  </MemoryRouter>
);

describe('InvitationAcceptModal', () => {
  it('accepts the invite once the person has signed in', () => {
    const { rerender } = render(page(SIGNED_OUT));
    fireEvent.click(screen.getByText('Login'));
    screen.getByText('Sign-in form');
    expect(screen.queryByText(/Accepting/)).toBeNull();

    rerender(page(SIGNED_IN));
    screen.getByText('Accepting abc');
  });

  it('waits while a saved copy of the account is shown', () => {
    const { rerender } = render(page(SIGNED_IN, true));
    expect(screen.queryByText(/Accepting/)).toBeNull();
    rerender(page(SIGNED_IN, false));
    screen.getByText('Accepting abc');
  });

  it('forgets the invite when the popup is closed', () => {
    const { rerender } = render(page(SIGNED_OUT));
    const close = document.querySelector('.remove-close-button');
    fireEvent.click(close as Element);
    rerender(page(SIGNED_IN));
    expect(screen.queryByText(/Accepting/)).toBeNull();
  });
});
