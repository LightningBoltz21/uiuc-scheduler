import React from 'react';
import { act, render } from '@testing-library/react';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../../data/beans/Oscar';
import Section from '.';
import { Section as SectionBean } from '../../data/beans';
import { Seating } from '../../data/beans/Section';
import { makeCourse, makeOscar, makeSection } from '../../utils/testOscar';

// Stands in for the availability tooltip, so that the test can open & close it
type TooltipProps = { afterShow?: () => void; afterHide?: () => void };
let mockTooltip: TooltipProps = {};
jest.mock('../Tooltip', () => ({
  __esModule: true,
  default: (props: TooltipProps): null => {
    if (props.afterShow) mockTooltip = props;
    return null;
  },
}));
// Importing every component would include the map library
jest.mock('..', () => ({
  ActionRow: ({
    label,
    children,
  }: {
    label: React.ReactNode;
    children: React.ReactNode;
  }): React.ReactElement => (
    <div>
      {label}
      {children}
    </div>
  ),
}));

const fetchSeating = jest.fn<Promise<Seating>, [string]>();
const section = {
  id: 'AL1',
  crn: '31208',
  scheduleType: 'Lecture',
  meetings: [],
  course: { id: 'CS 225' },
  fetchSeating,
} as unknown as SectionBean;

function renderSection(): { rerender: () => void; unmount: () => void } {
  const element = (): React.ReactElement => (
    <Section section={section} pinned={false} color={undefined} />
  );
  const { rerender, unmount } = render(element());
  return { rerender: () => rerender(element()), unmount };
}

const open = (): void => act(() => mockTooltip.afterShow?.());
const close = (): void => act(() => mockTooltip.afterHide?.());
const wait = (ms: number): Promise<void> =>
  act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });

describe('Section availability', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    fetchSeating.mockResolvedValue([[1, 1, 0, 0], 0]);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('is checked when the tooltip stays open', async () => {
    renderSection();
    open();
    await wait(300);
    expect(fetchSeating).toHaveBeenCalledTimes(0);
    await wait(100);
    expect(fetchSeating).toHaveBeenCalledTimes(1);
  });

  it('is not checked when the tooltip closes again', async () => {
    const { rerender } = renderSection();
    open();
    // Hovering a section highlights it on the calendar, which re-renders it
    rerender();
    await wait(150);
    close();
    await wait(1000);
    expect(fetchSeating).toHaveBeenCalledTimes(0);
  });

  it('is not checked after the section is removed', async () => {
    const { unmount } = renderSection();
    open();
    unmount();
    await wait(1000);
    expect(fetchSeating).toHaveBeenCalledTimes(0);
  });
});

it('shows the title of a topics class', () => {
  const topicsSection = makeSection('10001', []);
  topicsSection[7] = 'Applied Large Language Models';
  const oscar = makeOscar({
    'CS 498': makeCourse('Special Topics', {
      ALL: topicsSection,
      OTH: makeSection('10002', []),
    }),
  });
  const getLabel = (crn: string): string | null => {
    const { container } = render(
      <Section
        section={oscar.findSection(crn) as SectionBean}
        pinned={false}
        color={undefined}
      />
    );
    return container.querySelector('.section-label')?.textContent ?? null;
  };
  expect(getLabel('10001')).toBe('ALLApplied Large Language ModelsLecture');
  expect(getLabel('10002')).toBe('OTHLecture');
});
