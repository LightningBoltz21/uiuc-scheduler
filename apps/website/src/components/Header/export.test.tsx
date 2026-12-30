import React, { useContext, useMemo } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import domtoimage from 'dom-to-image';

import Header from '.';
import Oscar from '../../data/beans/Oscar';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { CrawlerMeeting, Event } from '../../types';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeSection, makeTermData } from '../../utils/testOscar';

// Uses the "Export" menu, and reads the files that it saves

jest.mock('dom-to-image');
// The desktop layout
jest.mock('../../hooks/useScreenWidth', () => ({
  __esModule: true,
  default: (): boolean => true,
}));

const meet = (period: number, days: string, room: string): CrawlerMeeting => [
  period,
  days,
  room,
  -1,
  [],
  0,
  -1,
  -1,
];
const data = makeTermData({
  'CS 225': makeCourse('Data Structures', {
    AL1: makeSection('31208', [
      meet(0, 'TR', '1404 Siebel Center'),
      meet(1, 'F', '27 Lincoln Hall'),
    ]),
  }),
});
data.caches.periods = ['1230 - 1350', '0905 - 0955'];
data.caches.dateRanges = ['Jan 19, 2027 - May 5, 2027'];
const oscar = new Oscar(data, '202702');
const WORK: Event = {
  id: '1',
  name: 'Work',
  days: ['M', 'W'],
  period: { start: 14 * 60, end: 17 * 60 },
};

let saved: { name: string; file: Blob }[] = [];

/** Opens the "Export" menu and chooses something */
async function exportAs(
  option: string,
  { crns = [], events = [] }: { crns?: string[]; events?: Event[] }
): Promise<void> {
  function Page(): React.ReactElement {
    const [state, setters] = useContext(ScheduleContext);
    const value = useMemo<ScheduleContextValue>(() => {
      const schedule = { term: '202702', oscar, pinnedCrns: crns, events };
      return [{ ...state, ...schedule }, setters];
    }, [state, setters]);
    return (
      <ScheduleContext.Provider value={value}>
        <Header
          currentTab={0}
          onChangeTab={(): void => undefined}
          onToggleMenu={(): void => undefined}
          tabs={[]}
          captureRef={{ current: document.createElement('div') }}
        />
      </ScheduleContext.Provider>
    );
  }
  render(<Page />);
  fireEvent.click(screen.getByLabelText('Export'));
  fireEvent.click(screen.getByText(option));
  // The files are saved a moment later
  await act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 10);
      })
  );
}

const readText = (file: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (): void => resolve(reader.result as string);
    reader.readAsText(file);
  });

/** Lists the events in the calendar file, with only some of their fields */
async function getCalendar(): Promise<Record<string, string>[]> {
  expect(saved.map(({ name }) => name)).toEqual(['uiuc-scheduler.ics']);
  const text = await readText(saved[0]?.file as Blob);
  return text
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((event) =>
      Object.fromEntries(
        event
          .trim()
          .split(/\r?\n/)
          .map((line) => [
            line.slice(0, line.indexOf(':')),
            line.slice(line.indexOf(':') + 1),
          ])
      )
    );
}

describe('the "Export" menu', () => {
  beforeEach(() => {
    saved = [];
    // Saving a file is a click on a link to it
    let file: Blob;
    window.URL.createObjectURL = (blob: Blob): string => {
      file = blob;
      return '#file';
    };
    window.URL.revokeObjectURL = (): void => undefined;
    jest
      .spyOn(HTMLAnchorElement.prototype, 'dispatchEvent')
      .mockImplementation(function save(this: HTMLAnchorElement) {
        saved.push({ name: this.download, file });
        return true;
      });
  });

  it('saves every class and event in a calendar file', async () => {
    await exportAs('ICS (Calendar) file', { crns: ['31208'], events: [WORK] });
    const calendar = await getCalendar();
    expect(calendar).toMatchObject([
      {
        'SUMMARY;LANGUAGE=en-us': 'CS 225',
        DESCRIPTION: 'Data Structures',
        LOCATION: '1404 Siebel Center',
        // The first Tuesday, in Chicago
        'DTSTART;TZID=America/Chicago': '20270119T123000',
        'DTEND;TZID=America/Chicago': '20270119T135000',
        RRULE: 'FREQ=WEEKLY;UNTIL=20270506T045959Z;BYDAY=TU,TH',
      },
      {
        'SUMMARY;LANGUAGE=en-us': 'CS 225',
        LOCATION: '27 Lincoln Hall',
        'DTSTART;TZID=America/Chicago': '20270122T090500',
        'DTEND;TZID=America/Chicago': '20270122T095500',
      },
      {
        'SUMMARY;LANGUAGE=en-us': 'Work',
        // The first Wednesday of the term
        'DTSTART;TZID=America/Chicago': '20270106T140000',
        'DTEND;TZID=America/Chicago': '20270106T170000',
      },
    ]);
    // Calendars only keep one of the events with the same ID
    expect(new Set(calendar.map(({ UID }) => UID)).size).toBe(3);
  });

  it('explains the time zone in the calendar file', async () => {
    await exportAs('ICS (Calendar) file', { crns: ['31208'] });
    expect(await getCalendar()).toHaveLength(2);
    const text = await readText(saved[0]?.file as Blob);
    expect(text).toMatch(/BEGIN:VTIMEZONE\s+TZID:America\/Chicago\s/);
  });

  it('also works with only events', async () => {
    await exportAs('ICS (Calendar) file', { events: [WORK] });
    expect(await getCalendar()).toHaveLength(1);
  });

  it('saves the picture of the calendar', async () => {
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(domtoimage.toBlob).mockResolvedValue(new Blob(['picture']));
    await exportAs('Download image', { crns: ['31208'] });
    // Not the files themselves: Jest runs out of memory when it prints one
    expect(saved.map(({ name }) => name)).toEqual(['schedule.png']);
    expect(await readText(saved[0]?.file as Blob)).toBe('picture');
  });
});
