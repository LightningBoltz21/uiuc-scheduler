import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  AccountContext,
  AccountContextValue,
  ScheduleContext,
  ScheduleContextValue,
} from '../../contexts';
import ComparisonPanel from '.';

jest.mock('..', () => ({
  CombinationContainer: (): null => null,
  ComparisonContainer: (): null => null,
}));
// These load the sign-in library
type ModalProps = { show: boolean };
jest.mock(
  '../LoginModal',
  () =>
    function ({ show }: ModalProps): React.ReactNode {
      return <p>{show && 'Sign-in form'}</p>;
    }
);
jest.mock(
  '../InvitationModal',
  () =>
    function ({ show }: ModalProps): React.ReactNode {
      return <p>{show && 'Share dialog'}</p>;
    }
);

const handleCompareSchedules = jest.fn();
const renderWith = (type: 'signedIn' | 'signedOut'): void => {
  render(
    <AccountContext.Provider value={{ type } as AccountContextValue}>
      <ScheduleContext.Provider value={[{}, {}] as ScheduleContextValue}>
        <ComparisonPanel
          handleCompareSchedules={handleCompareSchedules}
          pinnedSchedules={[]}
          compare
          expanded
          shareBackRemount={0}
        />
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
};

it.each([
  ['signedIn', 'Share dialog', 'Sign-in form'],
  ['signedOut', 'Sign-in form', 'Share dialog'],
] as const)('opens the right popup to share when %s', (type, right, wrong) => {
  renderWith(type);
  expect(screen.queryByText(right)).toBeNull();
  fireEvent.click(screen.getByText('Share Schedule'));
  screen.getByText(right);
  expect(screen.queryByText(wrong)).toBeNull();
});

it('turns off comparing', () => {
  renderWith('signedIn');
  fireEvent.click(screen.getByLabelText('Compare Schedules'));
  expect(handleCompareSchedules.mock.calls).toEqual([
    [false, undefined, undefined],
  ]);
});
