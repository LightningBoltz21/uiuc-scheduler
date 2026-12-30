import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { makeCourse, makeOscar } from '../../utils/testOscar';
import CourseAdd from '.';

/** Searches with the text box 200px below the top of the list */
function getScrollTop(isPhone: boolean, screenTop = 0): number {
  jest
    .spyOn(window, 'matchMedia')
    .mockReturnValue({ matches: isPhone } as MediaQueryList);
  Object.assign(window, { visualViewport: { pageTop: screenTop } });
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function getRect(this: Element) {
      const top = this.classList.contains('scroller') ? 180 : 380;
      return { top } as DOMRect;
    });
  const value = [
    {
      oscar: makeOscar({ 'CS 225': makeCourse('Data Structures', {}) }),
      desiredCourses: [],
      pinnedCrns: [],
      excludedCrns: [],
      colorMap: {},
    },
    {},
  ] as unknown as ScheduleContextValue;
  const { container, unmount } = render(
    <ScheduleContext.Provider value={value}>
      <div className="scroller">
        <CourseAdd />
      </div>
    </ScheduleContext.Provider>
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'cs' } });
  const scrollTop = container.querySelector('.scroller')?.scrollTop ?? -1;
  unmount();
  return scrollTop;
}

describe('the text box while searching', () => {
  it('moves to the top of the list on phones', () => {
    expect(getScrollTop(true)).toBe(200);
  });

  it('stays below what the keyboard pushed out of the screen', () => {
    expect(getScrollTop(true, 300)).toBe(80);
    expect(getScrollTop(true, 500)).toBe(0);
  });

  it("doesn't move on computers", () => {
    expect(getScrollTop(false)).toBe(0);
  });
});
