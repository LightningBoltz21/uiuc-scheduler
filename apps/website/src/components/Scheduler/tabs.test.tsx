import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import Scheduler from '.';

function MockButton({
  onClick,
  children,
}: React.ButtonHTMLAttributes<HTMLButtonElement>): React.ReactElement {
  return (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  );
}

jest.mock('..', () => ({
  Button: MockButton,
  Calendar: (): React.ReactElement => <p>The calendar</p>,
  CombinationContainer: (): React.ReactElement => <p>The combinations</p>,
  CourseContainer: (): React.ReactElement => <input placeholder="Event Name" />,
  ComparisonPanel: (): null => null,
}));
// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);
// The phone layout
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => false,
}));

it('keeps what you were doing in Courses while you look at a tab', () => {
  render(
    <MemoryRouter>
      <Scheduler />
    </MemoryRouter>
  );
  const input = screen.getByPlaceholderText<HTMLInputElement>('Event Name');
  const getDisplay = (): string | undefined =>
    input.parentElement?.style.display;
  fireEvent.change(input, { target: { value: 'Gym' } });

  fireEvent.click(screen.getByText('Calendar'));
  screen.getByText('The calendar');
  expect(getDisplay()).toBe('none');
  fireEvent.click(screen.getByText('Combinations'));
  screen.getByText('The combinations');
  expect(getDisplay()).toBe('none');

  fireEvent.click(screen.getByText('Courses'));
  expect(getDisplay()).toBe('contents');
  expect(input.value).toBe('Gym');
});
