import React from 'react';
import { render } from '@testing-library/react';

import Instructor from '.';

describe('Instructor', () => {
  // The tooltip library looks up its anchor with `[id='...']`,
  // so an apostrophe in the ID is a syntax error that takes down the tab
  it('renders a name with an apostrophe', () => {
    const { getByText } = render(
      <Instructor color="" name="O'Brien, W" sections={[]} gpa="3.50" />
    );
    expect(getByText("O'Brien, W")).toBeTruthy();
  });

  it('gives each tooltip its own ID', () => {
    const { container } = render(
      <>
        <Instructor color="" name="Doe, J" sections={[]} gpa="3.50" />
        <Instructor color="" name="Doe, J" sections={[]} gpa="3.50" />
      </>
    );
    const ids = Array.from(container.querySelectorAll('[id]')).map(
      (button) => button.id
    );
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });

  it('only links real people to their ratings', () => {
    const links = (name: string): number =>
      render(
        <Instructor color="" name={name} sections={[]} gpa="N/A" />
      ).container.querySelectorAll('a').length;
    expect(links('Doe, J')).toBe(1);
    // What the crawler calls sections without an instructor
    expect(links('Unassigned Instructor')).toBe(0);
  });
});
