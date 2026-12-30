import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import Oscar from '../../data/beans/Oscar';
import { ScheduleContext, ScheduleContextValue } from '../../contexts';
import { CrawlerSection } from '../../types';
import Map from '.';

jest.mock('mapbox-gl', () => ({}));
// Drawing the map needs WebGL. This only provides the real pins with a view.
jest.mock('react-map-gl', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const {
    _MapContext: MapContext,
    WebMercatorViewport,
    Marker,
  } = jest.requireActual<{
    _MapContext: import('react').Context<unknown>;
    WebMercatorViewport: new (view: unknown) => unknown;
    Marker: unknown;
  }>('react-map-gl');
  return {
    __esModule: true,
    default: ({
      children,
      viewState,
    }: {
      children: import('react').ReactNode;
      viewState: Record<string, number>;
    }): import('react').ReactElement => {
      const viewport = new WebMercatorViewport({
        ...viewState,
        width: 800,
        height: 600,
      });
      const value = { viewport, eventManager: null, map: null };
      return createElement(MapContext.Provider, { value }, children);
    },
    Marker,
    NavigationControl: (): null => null,
  };
});

const makeSection = (crn: string, location: number): CrawlerSection => [
  crn,
  [[0, 'MWF', 'Somewhere', location, [], 0, -1, -1]],
  3,
  0,
  0,
  [],
  0,
];

// The lab is somewhere else than the lecture, and has no set time
const SECTION_WITH_TWO_PLACES: CrawlerSection = [
  '10003',
  [
    [1, 'W', 'Lab', 2, [], 0, -1, -1],
    [0, 'MW', 'Lecture', 1, [], 0, -1, -1],
  ],
  3,
  0,
  0,
  [],
  0,
];

const oscar = new Oscar(
  {
    courses: {
      'CS 225': ['Known', { AL1: makeSection('10001', 1) }, undefined, null],
      'CS 233': ['Unknown', { AL2: makeSection('10002', 0) }, undefined, null],
      'ABE 128': ['Two', { LB1: SECTION_WITH_TWO_PLACES }, undefined, null],
    },
    caches: {
      periods: ['900 - 950', 'ARRANGED'],
      dateRanges: ['Jan 19, 2027 - May 5, 2027'],
      scheduleTypes: ['Lecture'],
      campuses: [],
      attributes: [],
      gradeBases: [],
      // This is how the crawler stores a place it has no coordinates for
      locations: [
        { lat: null, long: null },
        { lat: 40.1138, long: -88.2249 },
        { lat: 40.1028, long: -88.2243 },
      ],
      finalDates: [],
      finalTimes: [],
      fullCourseNames: {},
    },
    updatedAt: '2027-01-01T00:00:00.000Z',
    version: 3,
  },
  '202702'
);

describe('Map', () => {
  it('lists classes in unknown places next to the map', () => {
    const value = [
      { oscar, pinnedCrns: ['10001', '10002'] },
    ] as unknown as ScheduleContextValue;
    const { container } = render(
      <ScheduleContext.Provider value={value}>
        <Map />
      </ScheduleContext.Provider>
    );

    expect(container.querySelector('.pin-text')?.textContent).toBe(
      'CS 225 AL1'
    );
    expect(
      screen.getByText('Not on the map').parentElement?.textContent
    ).toContain('CS 233 AL2');
  });

  it('shows every meeting of a class, on the right day', () => {
    const value = [
      { oscar, pinnedCrns: ['10001', '10003'] },
    ] as unknown as ScheduleContextValue;
    const { container } = render(
      <ScheduleContext.Provider value={value}>
        <Map />
      </ScheduleContext.Provider>
    );
    const getPins = (): string[] =>
      Array.from(container.querySelectorAll('.pin-text')).map(
        (pin) => pin.textContent ?? ''
      );
    const open = (label: string): void => {
      const row = screen.getByText(label).closest('.day-select');
      fireEvent.click(row?.querySelector('.action') as Element);
    };
    expect(getPins()).toEqual(['CS 225 AL1ABE 128 LB1', 'ABE 128 LB1']);

    open('Monday');
    expect(getPins()).toEqual(['CS 225 AL1ABE 128 LB1']);
    open('Wednesday');
    expect(getPins()).toEqual(['ABE 128 LB1', 'CS 225 AL1ABE 128 LB1']);
    screen.getByText('W ARRANGED');
    open('Tuesday');
    expect(getPins()).toEqual([]);
    screen.getByText('No classes this day!');
  });

  it('says what to do when no section is selected', () => {
    const value = [
      { oscar, pinnedCrns: [] },
    ] as unknown as ScheduleContextValue;
    render(
      <ScheduleContext.Provider value={value}>
        <Map />
      </ScheduleContext.Provider>
    );
    screen.getByText('Select sections in the Scheduler tab to see them here.');
    expect(screen.queryByText('No classes this week!')).toBeNull();
  });
});
