import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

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

describe('renaming a schedule', () => {
  it.each([
    ['Backup plan', [['a', 'Backup plan']]],
    // It keeps the old name, which is also what the empty field shows
    ['', []],
    ['   ', []],
  ])('saves "%s" as %j', (name, renames) => {
    const renameVersion = jest.fn();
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
          allVersionNames: [{ id: 'a', name: 'Primary' }],
          setCurrentVersion: jest.fn(),
          addNewVersion: jest.fn(),
          deleteVersion: jest.fn(),
          renameVersion,
          cloneVersion: jest.fn(),
        }}
      />
    );
    fireEvent.click(screen.getByText('Primary'));
    fireEvent.click(document.getElementById('a-edit') as Element);
    const input = screen.getByPlaceholderText('Primary');
    fireEvent.change(input, { target: { value: name } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(renameVersion.mock.calls).toEqual(renames);
    expect(screen.queryByPlaceholderText('Primary')).toBeNull();
  });
});
