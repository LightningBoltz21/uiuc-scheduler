import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Select from '.';

/** Opens a menu that is 260px wide, like the one with the schedules */
function openMenu(left: number, screenWidth: number): string | undefined {
  jest
    .spyOn(document.documentElement, 'clientWidth', 'get')
    .mockReturnValue(screenWidth);
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue({ left, right: left + 260 } as DOMRect);
  render(
    <Select
      current="a"
      onChange={jest.fn()}
      options={[{ id: 'a', label: 'Primary' }]}
    />
  );
  fireEvent.click(screen.getByText('Primary'));
  return document.querySelector<HTMLElement>('.option-container')?.style.left;
}

describe('the position of a menu', () => {
  it('stays the same if the menu fits on the screen', () => {
    expect(openMenu(207, 1024)).toBe('');
  });

  it('moves to the left if the menu reaches past the right edge', () => {
    // From 107 to 367, with 8 left over
    expect(openMenu(207, 375)).toBe('-100px');
  });
});
