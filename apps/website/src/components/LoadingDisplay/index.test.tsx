import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import LoadingDisplay from '.';

const error = new Error('Request failed with status code 503');

function show(stillLoading: boolean): string {
  const { container } = render(
    <LoadingDisplay
      state={{ type: 'error', error, stillLoading, overview: String(error) }}
      name="the courses for this term"
    />
  );
  return container.textContent ?? '';
}

describe('LoadingDisplay', () => {
  it('says what to do while it keeps trying', () => {
    const text = show(true);
    expect(text).toContain("We couldn't load the courses for this term yet.");
    expect(text).toContain('check your internet connection');
  });

  it.each([true, false])(
    'only shows the technical details on request (still loading: %s)',
    (stillLoading) => {
      expect(show(stillLoading)).not.toContain('503');
      fireEvent.click(screen.getByText('Error Details'));
      expect(screen.getAllByText(/status code 503/)).not.toHaveLength(0);
    }
  );
});
