import React from 'react';

export type SignedOut = {
  type: 'signedOut';
};

export type SignedIn = {
  type: 'signedIn';
  signOut: () => void;
  getToken: () => Promise<string | void>;
  name: string | null;
  provider: string | null;
  email: string | null;
  id: string;
  /** Whether they signed in just now, instead of on an earlier visit */
  hasJustSignedIn?: boolean;
};

export type AccountContextValue = SignedOut | SignedIn;
export const AccountContext = React.createContext<AccountContextValue>({
  type: 'signedOut',
});

/**
 * Whether the app shows a copy of the account's schedules that can't be edited,
 * because it's still connecting to the cloud
 */
export const IsViewOnlyContext = React.createContext(false);
