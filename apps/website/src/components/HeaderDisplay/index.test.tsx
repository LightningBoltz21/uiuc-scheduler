import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitForElementToBeRemoved,
} from '@testing-library/react';

import HeaderDisplay from '.';

jest.mock('../HeaderActionBar', () => ({
  __esModule: true,
  default: (): null => null,
}));
// The desktop layout
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

describe('HeaderDisplay', () => {
  it('closes the delete popup when clicking outside it', async () => {
    const deleteVersion = jest.fn();
    render(
      <HeaderDisplay
        currentTab={0}
        onChangeTab={jest.fn()}
        onToggleMenu={jest.fn()}
        tabs={[]}
        termsState={{ type: 'loading' }}
        accountState={{ type: 'loading' }}
        versionsState={{
          type: 'loaded',
          currentVersion: 'a',
          allVersionNames: [
            { id: 'a', name: 'Primary' },
            { id: 'b', name: 'Secondary' },
          ],
          setCurrentVersion: jest.fn(),
          addNewVersion: jest.fn(),
          deleteVersion,
          renameVersion: jest.fn(),
          cloneVersion: jest.fn(),
        }}
      />
    );

    fireEvent.click(screen.getByText('Primary'));
    const deleteIcon = document.getElementById('a-delete');
    if (deleteIcon === null) throw new Error('no delete button');
    fireEvent.click(deleteIcon);
    expect(screen.getByText(/want to delete/).textContent).toContain('Primary');

    screen.getByRole('dialog', { name: 'Delete confirmation' });

    const backdrop = document.querySelector('.modal-backdrop');
    if (backdrop === null) throw new Error('no backdrop');
    fireEvent.click(backdrop);
    // It keeps showing the same name while it fades out
    expect(screen.getByText(/want to delete/).textContent).toContain('Primary');
    await waitForElementToBeRemoved(
      () => screen.queryByText(/want to delete/),
      { timeout: 4000 }
    );
    expect(deleteVersion).not.toHaveBeenCalled();
  });
});
