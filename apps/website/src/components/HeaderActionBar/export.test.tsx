import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import HeaderActionBar from '.';

const HINT = 'Select sections or add an event first.';

describe('the export menu', () => {
  it('says why there is nothing to export', () => {
    render(
      <HeaderActionBar
        accountState={{ type: 'loading' }}
        enableDownloadCalendar={false}
      />
    );
    fireEvent.click(screen.getByLabelText('Export'));
    screen.getByText(HINT);
    expect(screen.queryByText('Download image')).toBeNull();
  });

  it("can't be opened while the schedule is loading", () => {
    render(<HeaderActionBar accountState={{ type: 'loading' }} />);
    fireEvent.click(screen.getByLabelText('Export'));
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('has only the options when there is something to export', () => {
    render(
      <HeaderActionBar
        accountState={{ type: 'loading' }}
        enableDownloadCalendar
      />
    );
    fireEvent.click(screen.getByLabelText('Export'));
    screen.getByText('Download image');
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
