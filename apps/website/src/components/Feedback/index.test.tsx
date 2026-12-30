import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Feedback from '.';

it('says where to report a bug, until it is closed', () => {
  const open = jest.spyOn(window, 'open').mockReturnValue(null);
  render(<Feedback />);
  expect(screen.queryByText('Open GitHub Issue')).toBeNull();

  fireEvent.click(screen.getByLabelText('Feedback'));
  fireEvent.click(screen.getByText('Open GitHub Issue'));
  expect(open).toHaveBeenCalledWith(
    'https://github.com/lightningboltz21/uiuc-scheduler/issues/new/choose',
    '_blank'
  );

  fireEvent.click(screen.getByLabelText('Close'));
  expect(screen.queryByText('Open GitHub Issue')).toBeNull();
  screen.getByLabelText('Feedback');
});
