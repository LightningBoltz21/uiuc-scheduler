import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Palette from '.';

const BLUE = '#0062B1';
const RED = '#D33115';

function TestCourse(): React.ReactElement {
  const [shown, setShown] = useState(false);
  const [color, setColor] = useState(BLUE);
  return (
    <>
      <button type="button" onClick={(): void => setShown(!shown)}>
        Edit Color {color}
      </button>
      {shown && (
        <Palette
          color={color}
          onSelectColor={setColor}
          onClose={(): void => setShown(false)}
        />
      )}
      <button type="button">Next</button>
    </>
  );
}

const isOpen = (): boolean => screen.queryByRole('radiogroup') !== null;

describe('Palette', () => {
  let opener: HTMLElement;
  beforeEach(() => {
    render(<TestCourse />);
    opener = screen.getByText(`Edit Color ${BLUE}`);
    act(() => opener.focus());
    fireEvent.click(opener);
  });

  it('starts on the current color, and goes back after Enter', () => {
    const current = screen.getByRole('radio', { name: 'Dark blue' });
    expect(document.activeElement).toBe(current);
    fireEvent.click(screen.getByRole('radio', { name: 'Medium red' }));
    expect(opener.textContent).toBe(`Edit Color ${RED}`);

    expect(isOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Enter' });
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it.each<[string, () => unknown]>([
    [
      'the mouse leaves',
      (): unknown => fireEvent.mouseLeave(screen.getByRole('radiogroup')),
    ],
    [
      'something else is tapped',
      (): unknown => fireEvent.pointerDown(document.body),
    ],
    ['the focus moves on', (): void => screen.getByText('Next').focus()],
  ])('closes when %s', (_, leave) => {
    act(() => {
      leave();
    });
    expect(isOpen()).toBe(false);
  });

  it('closes with the button that opened it', () => {
    fireEvent.pointerDown(opener);
    act(() => opener.focus());
    expect(isOpen()).toBe(true);
    fireEvent.click(opener);
    expect(isOpen()).toBe(false);
  });

  it('closes after choosing a color on a phone', () => {
    jest
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: true } as MediaQueryList);
    fireEvent.click(screen.getByRole('radio', { name: 'Medium red' }));
    expect(opener.textContent).toBe(`Edit Color ${RED}`);
    expect(isOpen()).toBe(false);
  });
});
