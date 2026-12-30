import React from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../../data/beans/Oscar';
import Section from '.';
import { Section as SectionBean } from '../../data/beans';
import { makeCourse, makeOscar, makeSection } from '../../utils/testOscar';
import { asMockFunction } from '../../utils/tests';

jest.mock('axios');
// Shows the tooltip right away, instead of when the mouse is over the section
type TooltipProps = { afterShow?: () => void; children?: React.ReactNode };
jest.mock('../Tooltip', () => ({
  __esModule: true,
  default: ({ afterShow, children }: TooltipProps): React.ReactElement => (
    <button type="button" onClick={afterShow}>
      {children}
    </button>
  ),
}));

const GREEN = 'rgb(74, 222, 128)';
const RED = 'rgb(248, 113, 113)';
const ORANGE = 'rgb(251, 146, 60)';

describe('the status of a section', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    ['open', 'Open', GREEN],
    ['closed', 'Closed', RED],
    // Four in five sections are like this. They still have seats.
    ['restricted', 'Open (Restricted)', ORANGE],
    ['restricted', 'CrossListOpen (Restricted)', ORANGE],
    ['unknown', 'Unknown', ORANGE],
  ])('%s: "%s"', async (status, availability, color) => {
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockResolvedValue({
      data: { status, availability },
    });
    const oscar = makeOscar({
      'CS 225': makeCourse('Data Structures', { A: makeSection('10001', []) }),
    });
    const section = oscar.findSection('10001') as SectionBean;
    render(<Section section={section} pinned={false} color={undefined} />);

    await act(async () => {
      screen.getByText('Loading availability...').click();
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(screen.getByText(availability).style.color).toBe(color);
  });
});
