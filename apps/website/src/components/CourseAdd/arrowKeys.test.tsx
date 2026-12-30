import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { makeCourse, makeOscar } from '../../utils/testOscar';
import CourseAdd from '.';

const ids = ['CS 101', 'CS 102', 'CS 105'];

describe('CourseAdd', () => {
  it('keeps the course chosen with the arrow keys on the screen', () => {
    const shown: (string | null)[] = [];
    // The test environment doesn't have this
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
      shown.push(this.querySelector('.label')?.textContent ?? this.nodeName);
    };
    const value = [
      {
        oscar: makeOscar(
          Object.fromEntries(ids.map((id) => [id, makeCourse(id, {})]))
        ),
        desiredCourses: [],
        pinnedCrns: [],
        excludedCrns: [],
        colorMap: {},
      },
      {},
    ] as unknown as ScheduleContextValue;
    render(
      <ScheduleContext.Provider value={value}>
        <CourseAdd />
      </ScheduleContext.Provider>
    );
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'cs' } });
    expect(screen.getByRole('status').textContent).toBe('CS 101');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('status').textContent).toBe('CS 105');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    // The first one is right below the text box
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(shown.map((text) => text?.trim())).toEqual([
      'CS 102',
      'CS 105',
      'CS 102',
      'INPUT',
    ]);
  });
});
