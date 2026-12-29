import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Tooltip from '.';

const wait = (ms: number): Promise<void> =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });

describe('Tooltip', () => {
  it('is only mounted once its anchor is hovered', async () => {
    const afterShow = jest.fn();
    const afterHide = jest.fn();
    render(
      <>
        <button type="button" id="anchor">
          Anchor
        </button>
        <Tooltip anchorId="anchor" afterShow={afterShow} afterHide={afterHide}>
          Details
        </Tooltip>
      </>
    );
    await wait(100);
    expect(screen.queryByRole('tooltip')).toBeNull();

    // The very first hover has to show it
    fireEvent.mouseEnter(screen.getByText('Anchor'));
    await wait(100);
    expect(screen.getByRole('tooltip').textContent).toBe('Details');
    expect(afterShow).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(screen.getByText('Anchor'));
    await wait(100);
    expect(afterHide).toHaveBeenCalledTimes(1);

    fireEvent.mouseEnter(screen.getByText('Anchor'));
    await wait(100);
    expect(afterShow).toHaveBeenCalledTimes(2);
  });

  it('stays hidden if the mouse only passes over its anchor', async () => {
    const afterShow = jest.fn();
    render(
      <>
        <button type="button" id="anchor">
          Anchor
        </button>
        <Tooltip anchorId="anchor" afterShow={afterShow}>
          Details
        </Tooltip>
      </>
    );
    fireEvent.mouseEnter(screen.getByText('Anchor'));
    fireEvent.mouseLeave(screen.getByText('Anchor'));
    await wait(100);
    expect(afterShow).not.toHaveBeenCalled();
  });

  it('is mounted when it is opened from outside', () => {
    render(
      <Tooltip anchorId="anchor" isOpen>
        Details
      </Tooltip>
    );
    expect(screen.getByRole('tooltip').textContent).toBe('Details');
  });
});
