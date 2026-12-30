import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import HeaderActionBar from '.';

/** Chooses "Copy CRNs to clipboard" in the "Export" menu */
function copyCrns(wasCopied: boolean): void {
  render(
    <HeaderActionBar
      accountState={{ type: 'loading' }}
      onCopyCrns={(): boolean => wasCopied}
      enableCopyCrns
    />
  );
  fireEvent.click(screen.getByLabelText('Export'));
  fireEvent.click(screen.getByText('Copy CRNs to clipboard'));
}

describe('HeaderActionBar', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('says for a moment that the CRNs were copied', () => {
    copyCrns(true);
    screen.getByText('Copied!');
    screen.getByLabelText('Copied!');

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Copied!')).toBeNull();
    screen.getByLabelText('Export');
  });

  it("doesn't say so when copying failed", () => {
    copyCrns(false);
    expect(screen.queryByText('Copied!')).toBeNull();
  });
});
