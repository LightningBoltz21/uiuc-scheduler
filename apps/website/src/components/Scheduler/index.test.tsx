import React, { useContext } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Scheduler from '.';
import { OverlayCrnsContext } from '../../contexts';

const mockOnRender = jest.fn();

// Small versions of the parts of the page
const mockCalendar = ({
  overlayCrns,
}: {
  overlayCrns: string[];
}): React.ReactElement => (
  <div data-testid="calendar">{overlayCrns.join()}</div>
);

function MockCourseContainer(): React.ReactElement {
  const [getOverlayCrns, setOverlayCrns] = useContext(OverlayCrnsContext);
  mockOnRender();
  return (
    <button
      type="button"
      onClick={(): void => setOverlayCrns([...getOverlayCrns(), '12345'])}
    >
      Section
    </button>
  );
}

jest.mock('..', () => ({
  Button: (): null => null,
  Calendar: (props: { overlayCrns: string[] }): React.ReactElement =>
    mockCalendar(props),
  CombinationContainer: (): null => null,
  ComparisonPanel: (): null => null,
  CourseContainer: (): React.ReactElement => MockCourseContainer(),
}));

describe('Scheduler', () => {
  it('only updates the calendar when the overlay changes', () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
    })) as unknown as typeof window.matchMedia;

    render(<Scheduler />);
    expect(screen.getByTestId('calendar').textContent).toBe('');
    const renderCount = mockOnRender.mock.calls.length;

    fireEvent.click(screen.getByText('Section'));
    expect(screen.getByTestId('calendar').textContent).toBe('12345');
    fireEvent.click(screen.getByText('Section'));
    expect(screen.getByTestId('calendar').textContent).toBe('12345,12345');
    expect(mockOnRender).toHaveBeenCalledTimes(renderCount);
  });
});
