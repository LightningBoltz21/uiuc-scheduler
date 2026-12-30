import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import NavDrawer from '.';

// Importing every component would include the map library
jest.mock('..', () => ({
  Button: jest.requireActual<{ default: unknown }>('../Button').default,
}));

function TestApp(): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavDrawer open={open} onClose={(): void => setOpen(false)}>
        <button type="button">Map</button>
      </NavDrawer>
      <button type="button" onClick={(): void => setOpen(true)}>
        Menu
      </button>
    </>
  );
}

const isOpen = (): boolean =>
  document.querySelector('.drawer-outer.open') !== null;

describe('NavDrawer', () => {
  let menuButton: HTMLElement;
  beforeEach(() => {
    render(<TestApp />);
    menuButton = screen.getByText('Menu');
    act(() => menuButton.focus());
    fireEvent.click(menuButton);
  });

  it('has the focus while it is open, and gives it back', () => {
    const closeButton = screen.getByRole('button', { name: 'Close Menu' });
    expect(document.activeElement).toBe(closeButton);
    fireEvent.click(closeButton);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(menuButton);
  });

  it('closes with Escape, unless something else uses that key', () => {
    // For example a dialog that was opened from the menu
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(isOpen()).toBe(true);
    fireEvent.keyDown(screen.getByText('Map'), { key: 'Escape' });
    expect(isOpen()).toBe(false);
  });
});
