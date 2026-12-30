import React, { useContext, useMemo } from 'react';
import { fireEvent, render } from '@testing-library/react';

import Oscar from '../../data/beans/Oscar';
import { Calendar, Event as EventRow, Section } from '..';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { Section as SectionBean } from '../../data/beans';
import { CrawlerMeeting, Event } from '../../types';
import { makeCourse, makeSection, makeTermData } from '../../utils/testOscar';

// Checks what the page says about when and where a class is

const PERIODS = ['0905 - 0955', '1230 - 1350', '1400 - 1450'];
const meet = (time: string, days: string, room: string): CrawlerMeeting => [
  PERIODS.indexOf(time),
  days,
  room,
  -1,
  ['Doe, J'],
  0,
  -1,
  -1,
];

const data = makeTermData({
  'CS 225': makeCourse('Data Structures', {
    AL1: makeSection('31208', [
      meet('1230 - 1350', 'TR', '1404 Siebel Center'),
      meet('0905 - 0955', 'F', '27 Lincoln Hall'),
    ]),
  }),
  'MATH 257': makeCourse('Linear Algebra', {
    BDA: makeSection('70112', [meet('1230 - 1350', 'R', '1 Altgeld Hall')]),
    BDB: makeSection('70113', [meet('1400 - 1450', 'R', '2 Altgeld Hall')]),
  }),
});
data.caches.periods = PERIODS;
const oscar = new Oscar(data, '202702');

const LUNCH: Event = {
  id: '1',
  name: 'Lunch',
  // The order that the days were clicked in
  days: ['W', 'M'],
  period: { start: 12 * 60, end: 12 * 60 + 45 },
};

function Page({
  crns = [],
  events = [],
  children,
}: {
  crns?: string[];
  events?: Event[];
  children: React.ReactNode;
}): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const value = useMemo<ScheduleContextValue>(
    () => [{ ...state, oscar, pinnedCrns: crns, events }, setters],
    [state, setters, crns, events]
  );
  return (
    <ScheduleContext.Provider value={value}>
      {children}
    </ScheduleContext.Provider>
  );
}

const getText = (parent: Element, selector: string): string =>
  parent.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ??
  '';
const round = (number: number): number => Math.round(number * 100) / 100;

/** Lists the blocks on the calendar, by day and time */
function getBlocks(crns: string[], events: Event[] = []): unknown[] {
  const { container } = render(
    <Page crns={crns} events={events}>
      <Calendar overlayCrns={[]} />
    </Page>
  );
  return Array.from(container.querySelectorAll<HTMLElement>('.meeting'))
    .map((block) => {
      const { left, top, width, height } = block.style;
      return {
        name: getText(block, '.ids'),
        period: getText(block, '.period'),
        where: getText(block, '.where'),
        // The calendar has 5 days, and 14 hours starting at 8 am
        day: round(parseFloat(left) / 20),
        hour: round(8 + (parseFloat(top) / 100) * 14),
        hours: round((parseFloat(height) / 100) * 14),
        width: round(parseFloat(width) / 20),
      };
    })
    .sort((a, b) => a.day - b.day || a.hour - b.hour);
}
const [TUESDAY, THURSDAY, FRIDAY] = [1, 3, 4];

describe('the calendar', () => {
  it('shows each meeting of a class at its own time and place', () => {
    const afternoon = {
      name: 'CS 225 AL1',
      period: '12:30 - 1:50 pm',
      where: '1404 Siebel Center',
      hour: 12.5,
      hours: 1.33,
      width: 1,
    };
    const morning = {
      name: 'CS 225 AL1',
      period: '9:05 - 9:55 am',
      where: '27 Lincoln Hall',
      hour: 9.08,
      hours: 0.83,
      width: 1,
    };
    expect(getBlocks(['31208'])).toEqual([
      { ...afternoon, day: TUESDAY },
      { ...afternoon, day: THURSDAY },
      { ...morning, day: FRIDAY },
    ]);
  });

  it('shows classes at the same time next to each other', () => {
    const thursday = getBlocks(['31208', '70112', '70113']).slice(1, 4);
    expect(thursday).toMatchObject([
      { hour: 12.5, day: THURSDAY, width: 0.5 },
      { hour: 14, day: THURSDAY, width: 1 },
      { hour: 12.5, day: THURSDAY + 0.5, width: 0.5 },
    ]);
  });

  it('labels the hours', () => {
    const { container } = render(
      <Page>
        <Calendar overlayCrns={[]} />
      </Page>
    );
    const labels = Array.from(container.querySelectorAll('.time .label'));
    expect(labels.map((label) => label.textContent)).toEqual(
      '8am 9am 10am 11am 12pm 1pm 2pm 3pm 4pm 5pm 6pm 7pm 8pm 9pm'.split(' ')
    );
  });

  it('has the CRN and the room of a class in its details', () => {
    const { container } = render(
      <Page crns={['70112']}>
        <Calendar overlayCrns={[]} />
      </Page>
    );
    fireEvent.click(container.querySelector('.meeting') as Element);
    const rows = Array.from(document.querySelectorAll('.popover tr'));
    const details = rows.map((row) =>
      Array.from(row.children).map(({ textContent }) => textContent)
    );
    expect(details).toContainEqual(['CRN', '70112']);
    expect(details).toContainEqual(['Location', '1 Altgeld Hall']);
  });
});

describe('the lists next to the calendar', () => {
  it('show every time of a class', () => {
    const { container } = render(
      <Page>
        <Section
          section={oscar.findSection('31208') as SectionBean}
          pinned={false}
          color={undefined}
        />
      </Page>
    );
    const meetings = Array.from(
      container.querySelectorAll('.section-details .meeting')
    );
    expect(
      meetings.map((meeting) => [
        getText(meeting, '.days'),
        getText(meeting, '.period'),
      ])
    ).toEqual([
      ['TR', '12:30 - 1:50 pm'],
      ['F', '9:05 - 9:55 am'],
    ]);
  });

  it('show the days of an event in order', () => {
    const { container } = render(
      <Page events={[LUNCH]}>
        <EventRow event={LUNCH} />
      </Page>
    );
    expect(getText(container, '.event-row')).toBe('MW 12:00 - 12:45 pm');
  });
});
