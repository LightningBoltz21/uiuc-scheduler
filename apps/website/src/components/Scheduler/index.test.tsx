import React, { useContext } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { OverlayCrnsContext } from '../../contexts';
import { COMPARE_STORAGE_KEY } from '../../data/hooks/useCompareStateFromStorage';
import Scheduler from '.';

const renders = { calendar: 0, courses: 0, panel: 0 };
let setOverlayCrns: (next: string[]) => void;

function MockCalendar({
  overlayCrns,
}: {
  overlayCrns: string[];
}): React.ReactElement {
  renders.calendar += 1;
  return <p data-testid="calendar">{overlayCrns.join()}</p>;
}

function MockCourseContainer(): React.ReactElement {
  // Every section in the real course list uses this context
  [, setOverlayCrns] = useContext(OverlayCrnsContext);
  renders.courses += 1;
  return <p>Courses</p>;
}

function MockComparisonPanel(): React.ReactElement {
  renders.panel += 1;
  return <p>Panel</p>;
}

jest.mock('..', () => ({
  Button: (): null => null,
  Calendar: MockCalendar,
  CombinationContainer: (): null => null,
  CourseContainer: MockCourseContainer,
  ComparisonPanel: MockComparisonPanel,
}));

// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);

let mockIsDesktop = true;
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => mockIsDesktop,
}));

const renderAt = (url: string): ReturnType<typeof render> =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Scheduler />
    </MemoryRouter>
  );

beforeEach(() => {
  mockIsDesktop = true;
  localStorage.clear();
});

describe('Scheduler', () => {
  it('only re-renders the calendar when a section is hovered', () => {
    const { getByTestId, getByText } = renderAt('/');
    expect(getByText('Courses')).toBeTruthy();
    expect(getByText('Panel')).toBeTruthy();
    const before = { ...renders };

    act(() => setOverlayCrns(['12345']));
    expect(getByTestId('calendar').textContent).toBe('12345');
    act(() => setOverlayCrns([]));
    expect(getByTestId('calendar').textContent).toBe('');

    expect(renders).toEqual({ ...before, calendar: before.calendar + 2 });
  });

  it.each([
    ['a computer', true],
    ['a phone', false],
  ])('shows the result of an invite link on %s', async (_, isDesktop) => {
    mockIsDesktop = isDesktop;
    renderAt('/?inviteId=1&status=success&email=alma@example.com');
    await screen.findByText(/You have successfully added a new schedule/);

    // Closing it opens the comparison, but there is none on phones
    fireEvent.click(screen.getByLabelText('Close'));
    expect(localStorage.getItem(COMPARE_STORAGE_KEY)).toBe(String(isDesktop));
  });

  it("doesn't start comparing when an invite failed", async () => {
    renderAt('/?inviteId=1&status=invite-expired&email=none');
    await screen.findByText('Invite Expired');
    fireEvent.click(screen.getByLabelText('Close'));
    expect(localStorage.getItem(COMPARE_STORAGE_KEY)).toBe('false');
  });
});
