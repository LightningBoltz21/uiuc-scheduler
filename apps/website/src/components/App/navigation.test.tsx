import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  AppMobileNavDisplay,
  AppNavigationContext,
  AppNavigationContextValue,
} from './navigation';

// Importing every component would include the map library
jest.mock('..', () => ({
  Button: jest.requireActual<{ default: unknown }>('../Button').default,
  NavDrawer: jest.requireActual<{ default: unknown }>('../NavDrawer').default,
  NavMenu: jest.requireActual<{ default: unknown }>('../NavMenu').default,
}));
jest.mock('../HeaderActionBar', () => (): null => null);

describe('AppMobileNavDisplay', () => {
  it('closes the menu when a tab is chosen', () => {
    const value: AppNavigationContextValue = {
      currentTabIndex: 0,
      setTabIndex: jest.fn(),
      isDrawerOpen: true,
      openDrawer: jest.fn(),
      closeDrawer: jest.fn(),
    };
    render(
      <AppNavigationContext.Provider value={value}>
        <AppMobileNavDisplay />
      </AppNavigationContext.Provider>
    );
    fireEvent.click(screen.getByText('Map'));
    expect(value.setTabIndex).toHaveBeenCalledWith(1);
    expect(value.closeDrawer).toHaveBeenCalledTimes(1);
  });
});
