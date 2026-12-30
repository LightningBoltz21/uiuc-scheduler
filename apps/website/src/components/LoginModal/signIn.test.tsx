import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { AccountContextValue } from '../../contexts/account';

// Signs in with the real sign-in library. Every other test has a stand-in for
// it. Nothing is sent to Google: its server and its script are pretend ones.

jest.mock('firebase/app', () => {
  const firebase = jest.requireActual<{ INTERNAL: { node?: unknown } }>(
    'firebase/app'
  );
  // Without this, it thinks that it's on a server instead of in a browser
  delete firebase.INTERNAL.node;
  return firebase;
});
// Working out where they go takes most of the time in tests
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));

const SETTINGS = {
  REACT_APP_FIREBASE_API_KEY: 'my-key',
  REACT_APP_FIREBASE_AUTH_DOMAIN: 'auth.example.com',
  REACT_APP_FIREBASE_PROJECT_ID: 'my-project',
};
const ANN = { localId: 'uid-1', email: 'ann@example.com' };
const PASSWORD = 'correct horse';
const claims = {
  iss: 'google',
  aud: 'my-project',
  sub: ANN.localId,
  exp: Math.floor(Date.now() / 1000) + 3600,
};
const TOKENS = {
  idToken: `header.${window.btoa(JSON.stringify(claims))}.signature`,
  refreshToken: 'refresh',
  expiresIn: '3600',
};

/** What Google's server says, or `null` for an error */
function getAnswer(url: string, body: Record<string, string>): object | null {
  const { pathname, searchParams } = new URL(url);
  if (searchParams.get('key') !== 'my-key') return null;
  switch (pathname.replace(/^.*\//, '')) {
    case 'getProjectConfig':
      return { authorizedDomains: ['localhost'] };
    case 'createAuthUri':
      return body['identifier'] === ANN.email
        ? { registered: true, signinMethods: ['password'] }
        : { registered: false };
    case 'verifyPassword':
      return body['email'] === ANN.email && body['password'] === PASSWORD
        ? { ...ANN, ...TOKENS }
        : null;
    case 'getAccountInfo': {
      const providerUserInfo = [{ providerId: 'password' }];
      return { users: [{ ...ANN, displayName: 'Ann Lee', providerUserInfo }] };
    }
    default:
      return null;
  }
}

class FakeRequest {
  // The library looks for this to see if the browser is too old
  withCredentials = false;

  readyState = 0;

  status = 0;

  responseText = '';

  onreadystatechange?: () => void;

  private url = '';

  open(_: string, url: string): void {
    this.url = url;
  }

  setRequestHeader = (): void => undefined;

  getAllResponseHeaders = (): string => '';

  abort = (): void => undefined;

  send(body?: string): void {
    const fields = JSON.parse(body || '{}') as Record<string, string>;
    const answer = getAnswer(this.url, fields);
    setTimeout(() => {
      this.readyState = 4;
      this.status = answer === null ? 400 : 200;
      this.responseText = JSON.stringify(answer ?? { error: { code: 400 } });
      this.onreadystatechange?.();
    });
  }
}

// The library talks to its window through a hidden frame that this script opens
type Answer = (answers: object[]) => void;
const frame = {
  ping: (onAnswer: Answer): Promise<void> => Promise.resolve(onAnswer([])),
  restyle: (): void => undefined,
  register: (): void => undefined,
  send: (_: string, message: unknown, onAnswer: Answer): void =>
    onAnswer([{ status: 'ACK', webStorageSupport: true }]),
};
const fakeGoogleScript = {
  iframes: {
    Iframe: (): void => undefined,
    getContext: (): unknown => ({
      open: (_: unknown, onOpen: (opened: typeof frame) => void): void =>
        onOpen(frame),
    }),
  },
};

let Page: () => React.ReactElement;
let account: AccountContextValue | undefined;

const waitUntilSignedOut = (): Promise<void> =>
  waitFor(() =>
    expect(document.querySelector('.fa-circle-user')).not.toBeNull()
  );

async function openForm(): Promise<void> {
  render(<Page />);
  await waitUntilSignedOut();
  fireEvent.click(screen.getByLabelText('Account'));
  fireEvent.click(screen.getByText('Sign in'));
  await screen.findByText('Sign in with email');
}

/** Who is signed in when the website is opened again in a new tab */
async function getUserOfNextVisit(): Promise<string | null> {
  window.sessionStorage.clear();
  jest.resetModules();
  const { auth } = await import('../../data/firebase');
  return new Promise((resolve) => {
    auth.onAuthStateChanged((user) => resolve(user && user.email));
  });
}

describe('signing in', () => {
  beforeAll(async () => {
    Object.assign(process.env, SETTINGS);
    Object.assign(window, {
      XMLHttpRequest: FakeRequest,
      gapi: fakeGoogleScript,
    });
    // These read the settings as soon as they are imported
    const { default: AccountDropdown } = await import('../AccountDropdown');
    const { default: useAccount } = await import('../../data/hooks/useAccount');
    Page = function Account(): React.ReactElement {
      const state = useAccount();
      account = state.type === 'loaded' ? state.result : undefined;
      return (
        <AccountDropdown
          state={state.type === 'loaded' ? state.result : { type: 'loading' }}
        />
      );
    };
  });

  it('opens a window of Google', async () => {
    const popup = {
      closed: false,
      focus: (): void => undefined,
      location: { href: '' },
    };
    jest
      .spyOn(window, 'open')
      .mockReturnValue(popup as unknown as ReturnType<typeof window.open>);
    await openForm();
    fireEvent.click(screen.getByText('Sign in with Google'));
    await waitFor(() => expect(popup.location.href).not.toBe(''));
    const { origin, searchParams } = new URL(popup.location.href);
    expect(origin).toBe('https://auth.example.com');
    expect(searchParams.get('providerId')).toBe('google.com');
    expect(searchParams.get('apiKey')).toBe('my-key');
  });

  it('works with an email address, until signing out', async () => {
    await openForm();
    fireEvent.click(screen.getByText('Sign in with email'));
    const email = await screen.findByLabelText('Email');
    fireEvent.change(email, { target: { value: ANN.email } });
    fireEvent.click(screen.getByText('Next'));
    const password = await screen.findByLabelText('Password');
    fireEvent.change(password, { target: { value: PASSWORD } });
    fireEvent.click(screen.getByText('Sign In'));

    // The form closes by itself
    await waitFor(() => expect(screen.queryByText('Cancel')).toBeNull());
    fireEvent.click(screen.getByLabelText('Account'));
    expect(document.getElementById('signed-in-label')?.textContent).toBe(
      'Signed in as:Ann Lee (ann@example.com) via password'
    );
    // The server only shares schedules with this
    if (account?.type !== 'signedIn') throw new Error('not signed in');
    expect(await account.getToken()).toBe(TOKENS.idToken);
    expect(await getUserOfNextVisit()).toBe(ANN.email);

    fireEvent.click(screen.getByText('Sign out'));
    await waitUntilSignedOut();
    expect(await getUserOfNextVisit()).toBeNull();
  });
});
