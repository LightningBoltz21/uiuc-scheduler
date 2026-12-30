import React from 'react';
import { render } from '@testing-library/react';

import { LoginModalContent } from '.';

jest.mock('react-firebaseui/FirebaseAuth', () => (): null => null);
jest.mock('../../data/firebase', () => ({
  firebase: { auth: (): null => null },
  firebaseConfig: {},
  authProviders: [],
}));

describe('LoginModalContent', () => {
  // Both buttons in the panel on the right open this one
  it('says what signing in is needed for', () => {
    const { container } = render(<LoginModalContent comparison />);
    expect(container.textContent).toContain(
      'You must sign in to share or compare schedules!'
    );
  });
});
