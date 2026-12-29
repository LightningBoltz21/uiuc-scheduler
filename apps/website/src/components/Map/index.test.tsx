import React from 'react';
import { render, screen } from '@testing-library/react';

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

const oscar = new Oscar(
  {
    courses: {
      'CS 225': ['Known', { AL1: makeSection('10001', 1) }, undefined, null],
      'CS 233': ['Unknown', { AL2: makeSection('10002', 0) }, undefined, null],
    },
    caches: {
      periods: ['900 - 950'],
      dateRanges: ['Jan 19, 2027 - May 5, 2027'],
      scheduleTypes: ['Lecture'],
      campuses: [],
      attributes: [],
      gradeBases: [],
      // This is how the crawler stores a place it has no coordinates for
      locations: [
        { lat: null, long: null },
        { lat: 40.1138, long: -88.2249 },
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
      screen.getByText('Undetermined').parentElement?.textContent
    ).toContain('CS 233 AL2');
  });
});
