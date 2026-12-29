import React, { useContext } from 'react';
import { act, render } from '@testing-library/react';

import { OverlayCrnsContext } from '../../contexts';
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
  Calendar: MockCalendar,
  CombinationContainer: (): null => null,
  CourseContainer: MockCourseContainer,
  ComparisonPanel: MockComparisonPanel,
}));

// The desktop layout shows everything at once
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

describe('Scheduler', () => {
  it('only re-renders the calendar when a section is hovered', () => {
    const { getByTestId, getByText } = render(<Scheduler />);
    expect(getByText('Courses')).toBeTruthy();
    expect(getByText('Panel')).toBeTruthy();
    const before = { ...renders };

    act(() => setOverlayCrns(['12345']));
    expect(getByTestId('calendar').textContent).toBe('12345');
    act(() => setOverlayCrns([]));
    expect(getByTestId('calendar').textContent).toBe('');

    expect(renders).toEqual({ ...before, calendar: before.calendar + 2 });
  });
});
