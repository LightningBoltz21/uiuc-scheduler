import React from 'react';
import { fireEvent, render } from '@testing-library/react';

import TimeBlocks, { makeSizeInfoKey } from '.';

const period = { start: 600, end: 650 };

/** Clicks a block, and returns what was called */
function clickBlock({ isPreview }: { isPreview: boolean }): string[] {
  const calls: string[] = [];
  const { container } = render(
    <div onClick={(): number => calls.push('around it')}>
      <TimeBlocks
        id="CS 225"
        meetingIndex={0}
        period={period}
        days={['M']}
        contentHeader={[]}
        contentBody={[]}
        popover={[]}
        capture={false}
        includeDetailsPopover={!isPreview}
        includeContent={!isPreview}
        sizeInfo={{
          M: { [makeSizeInfoKey(period)]: { period, rowIndex: 0, rowSize: 1 } },
        }}
        onSelectMeeting={(): number => calls.push('block')}
        handleMouseDown={(): number => calls.push('drag')}
      />
    </div>
  );
  const block = container.querySelector('.meeting') as Element;
  fireEvent.mouseDown(block);
  fireEvent.click(block);
  return calls;
}

describe('TimeBlocks', () => {
  it('selects a class that is clicked on the calendar', () => {
    expect(clickBlock({ isPreview: false })).toEqual(['drag', 'block']);
  });

  it('chooses the combination when its preview is clicked', () => {
    expect(clickBlock({ isPreview: true })).toEqual(['around it']);
  });
});
