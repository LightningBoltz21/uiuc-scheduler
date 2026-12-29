import React from 'react';
import { faBan, faThumbtack, faTimes } from '@fortawesome/free-solid-svg-icons';
import { render } from '@testing-library/react';

import ActionRow from '.';

const mockDrawn: string[] = [];

jest.mock('@fortawesome/react-fontawesome', () => ({
  FontAwesomeIcon: ({ icon }: { icon: { iconName: string } }): null => {
    mockDrawn.push(icon.iconName);
    return null;
  },
}));

describe('ActionRow', () => {
  it('only redraws the icons that changed', () => {
    // Callers pass new actions on every render, like this
    const row = (pinned: boolean): React.ReactElement => (
      <ActionRow
        label="A1"
        actions={[
          {
            icon: pinned ? faTimes : faThumbtack,
            onClick: (): void => undefined,
          },
          { icon: faBan, id: 'exclude', onClick: (): void => undefined },
        ]}
      />
    );
    const { rerender } = render(row(false));
    expect(mockDrawn).toEqual(['thumbtack', 'ban']);

    mockDrawn.length = 0;
    rerender(row(false));
    expect(mockDrawn).toEqual([]);

    rerender(row(true));
    expect(mockDrawn).toEqual([faTimes.iconName]);
  });
});
