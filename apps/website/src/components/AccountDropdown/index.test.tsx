import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitForElementToBeRemoved,
} from '@testing-library/react';

import AccountDropdown from '.';
import { ThemeContext } from '../../contexts';
import { AccountContextValue } from '../../contexts/account';
import useThemeFromStorage from '../../data/hooks/useThemeFromStorage';
import useBodyClass from '../../hooks/useBodyClass';

let mockReportUser: (user: unknown) => void;
jest.mock('../../data/firebase', () => ({
  isAuthEnabled: true,
  authProviders: [],
  firebaseConfig: {},
  firebase: {
    auth: (): unknown => ({
      onAuthStateChanged: (listener: typeof mockReportUser): (() => void) => {
        mockReportUser = listener;
        return () => undefined;
      },
    }),
  },
}));
// The sign-in library
jest.mock('react-firebaseui/FirebaseAuth', () => (): string => 'Sign-in form');

const signOut = jest.fn();
const ANN: AccountContextValue = {
  type: 'signedIn',
  id: 'uid-1',
  name: 'Ann Lee',
  email: 'ann@example.com',
  provider: 'password',
  signOut,
  getToken: () => Promise.resolve('token'),
};

/** The menu, with the theme of the page like in the app */
function Page({ state }: { state: AccountContextValue }): React.ReactElement {
  const theme = useThemeFromStorage();
  useBodyClass(theme[0]);
  return (
    <ThemeContext.Provider value={theme}>
      <AccountDropdown state={state} />
    </ThemeContext.Provider>
  );
}
function openMenu(state: AccountContextValue): void {
  render(<Page state={state} />);
  fireEvent.click(screen.getByLabelText('Account'));
}

describe('the account menu', () => {
  beforeEach(() => window.localStorage.clear());

  it('says who is signed in, and signs out', () => {
    openMenu(ANN);
    expect(document.getElementById('signed-in-label')?.textContent).toBe(
      'Signed in as:Ann Lee (ann@example.com) via password'
    );
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sign out'));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Ann Lee', 'AL'],
    ["Conor O'Brien", 'COB'],
    ['Élodie Martin', 'ÉM'],
    ['José Núñez', 'JN'],
    ['张伟', '张'],
    ['Нина Петрова', 'НП'],
    // Accounts without a name show their email address
    [null, 'aec'],
  ])('shows the initials of %s', (name, initials) => {
    render(<Page state={{ ...ANN, name }} />);
    expect(screen.getByLabelText('Account').textContent).toBe(initials);
  });

  it('shows the sign-in form until someone has signed in', async () => {
    openMenu({ type: 'signedOut' });
    expect(screen.queryByText('Sign-in form')).toBeNull();
    fireEvent.click(screen.getByText('Sign in'));
    screen.getByText('Sign-in form');

    act(() => mockReportUser(null));
    // Closing takes a moment
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 300);
        })
    );
    screen.getByText('Sign-in form');
    act(() => mockReportUser({ uid: 'uid-1' }));
    await waitForElementToBeRemoved(() => screen.queryByText('Sign-in form'));
  });

  it('switches between the dark and the light theme', () => {
    openMenu({ type: 'signedOut' });
    expect(document.body.className).toBe('dark');
    fireEvent.click(screen.getByText('Theme'));
    expect(document.body.className).toBe('light');
    fireEvent.click(screen.getByLabelText('Account'));
    fireEvent.click(screen.getByText('Theme'));
    expect(document.body.className).toBe('dark');
  });

  it.each([
    ['light', 'light'],
    // From another version of the site
    ['blue', 'dark'],
  ])('starts with the saved theme "%s" as %s', (saved, shown) => {
    window.localStorage.setItem('theme', JSON.stringify(saved));
    openMenu(ANN);
    expect(document.body.className).toBe(shown);
  });
});
