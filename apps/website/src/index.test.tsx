import fs from 'fs';
import path from 'path';
import { configure, fireEvent, screen, waitFor } from '@testing-library/react';

import sampleCourseIds from './data/sampleCourseIds.json';
import { CrawlerTermData } from './types';
import { makeCourse, makeSection, makeTermData } from './utils/testOscar';

// Starts the whole website like a browser does: with the real page and the
// first script. Every other test starts with one of the parts.
// Only the network and the library that draws the map are replaced.

const mockFiles: Record<string, unknown> = {};
jest.mock('axios', () => ({
  get: (url: string): Promise<unknown> => {
    // Only from where the deploy puts them
    const [, file = ''] =
      /^https:\/\/uiucscheduler\.org\/([^/]+)$/.exec(url) ?? [];
    return file in mockFiles
      ? Promise.resolve({ data: mockFiles[file] })
      : Promise.reject(new Error('Network Error'));
  },
}));
// It does nothing in tests, and has a test of its own
let mockRegistrations = 0;
jest.mock('./registerServiceWorker', () => (): void => {
  mockRegistrations += 1;
});
type WithChildren = { children?: React.ReactNode };
jest.mock('mapbox-gl', () => ({}));
jest.mock('react-map-gl', () => ({
  __esModule: true,
  default: ({ children }: WithChildren): unknown => children,
  Marker: ({ children }: WithChildren): unknown => children,
  NavigationControl: (): null => null,
}));

/** Each course has one class a week, one after another */
const makeData = (ids: string[]): CrawlerTermData => {
  const courses = ids.map((id, i) => {
    const room = `${i} Altgeld Hall`;
    const section = makeSection(`1000${i}`, [
      [i, 'M', room, 0, ['Doe, J'], -1, -1, -1],
    ]);
    return [id, makeCourse(`About ${id}`, { [`A${i}`]: section })] as const;
  });
  const data = makeTermData(Object.fromEntries(courses));
  data.caches.periods = ids.map((_, i) => `${9 + i}00 - ${9 + i}50`);
  data.caches.locations = [{ lat: 40.109, long: -88.228 }];
  return data;
};
const SAMPLES = sampleCourseIds.slice(0, 4);
Object.assign(mockFiles, {
  'index.json': { terms: [{ term: '202702', name: 'Spring 2027' }] },
  '202702.json': makeData([...SAMPLES, 'LAW 794']),
  '202702.sample.json': makeData(SAMPLES),
});

const PAGE = fs.readFileSync(
  path.join(__dirname, '../public/index.html'),
  'utf-8'
);
let width = 1400;

type Listener = Parameters<typeof window.addEventListener>;
const listeners: Listener[] = [];

/** Opens the website in a new tab, which only knows what the last one saved */
async function openSite(address = ''): Promise<void> {
  // The last tab is closed, so it doesn't react to the new address
  listeners.splice(0).forEach((args) => window.removeEventListener(...args));
  window.location.hash = address;
  document.body.innerHTML = /<body>([^]*)<\/body>/.exec(PAGE)?.[1] ?? '';
  jest.resetModules();
  await import('.');
}

const getTexts = (selector: string): string[] =>
  Array.from(document.querySelectorAll(selector)).map(
    ({ textContent }) => textContent?.replace(/\s+/g, ' ').trim() ?? ''
  );
const waitForTexts = (selector: string, texts: string[]): Promise<void> =>
  waitFor(() => expect(getTexts(selector)).toEqual(texts));
const waitForClasses = (ids: string[]): Promise<void> =>
  waitForTexts('.calendar .meeting .course-id', ids);
const SAMPLE_BANNER = 'These are sample courses.';
const MENU = '.Header .version-switch';

describe('the website', () => {
  beforeAll(() => {
    // Each tab has its own React, which draws whenever it wants to
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
    configure({ eventWrapper: (send): unknown => send() });

    const { matchMedia, addEventListener } = window;
    window.addEventListener = (...args: Listener): void => {
      listeners.push(args);
      addEventListener.call(window, ...args);
    };
    window.matchMedia = (query): MediaQueryList => ({
      ...matchMedia(query),
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= width,
    });
    // There are no grades
    window.fetch = (): Promise<Response> =>
      Promise.resolve({ status: 404 } as Response);
  });

  it('starts with a sample schedule, which can be cleared', async () => {
    await openSite();
    await waitForClasses(SAMPLES);
    expect(document.body.className).toBe('dark');
    expect(mockRegistrations).toBe(1);
    expect(getTexts('.Header .semester .text')).toEqual(['Spring 2027']);
    expect(getTexts('.Header .credits')).toEqual(['12 Credits']);

    // Adds a course, once all courses are there
    const input = screen.getByPlaceholderText(/^Add a course/);
    fireEvent.change(input, { target: { value: 'law 794' } });
    await waitForTexts('.CourseAdd .Course .course-title', ['About LAW 794']);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(screen.getAllByLabelText('Show Sections')).toHaveLength(5)
    );
    fireEvent.click(screen.getAllByLabelText('Show Sections')[4] as Element);

    // The calendar shows a class while the mouse is over it
    const select = await screen.findByLabelText('Select A4');
    const row = select.closest('.Section') as Element;
    fireEvent.mouseEnter(row);
    await waitForClasses([...SAMPLES, 'LAW 794']);
    fireEvent.mouseLeave(row);
    await waitForClasses(SAMPLES);
    fireEvent.click(select);
    await waitForClasses([...SAMPLES, 'LAW 794']);

    // Only the first schedule has sample courses. A copy is your own.
    screen.getByText(SAMPLE_BANNER);
    fireEvent.click(document.querySelector(`${MENU} > .text`) as Element);
    fireEvent.click(await screen.findByLabelText('Create a Copy'));
    await waitForTexts(`${MENU} > .text`, ['Copy of Primary']);
    await waitForClasses([...SAMPLES, 'LAW 794']);
    expect(screen.queryByText(SAMPLE_BANNER)).toBeNull();
    fireEvent.click(screen.getByText('Primary'));
    await waitForTexts(`${MENU} > .text`, ['Primary']);

    fireEvent.click(await screen.findByLabelText('Clear sample courses'));
    await waitForClasses(['LAW 794']);
    expect(getTexts('.course-list .course-title')).toEqual(['About LAW 794']);
    // "Download image" takes a picture of this one, which nobody sees
    expect(getTexts('.capture-container .course-id')).toEqual(['LAW 794']);
    // Safari would scroll to it when it finds text there
    const capture = document.querySelector('.capture-container');
    expect(capture?.hasAttribute('inert')).toBe(true);
    expect(screen.queryByText(SAMPLE_BANNER)).toBeNull();
  });

  it('has the same schedule the next time, and shows it on a map', async () => {
    await openSite();
    await waitForClasses(['LAW 794']);
    expect(screen.queryByText(SAMPLE_BANNER)).toBeNull();

    fireEvent.click(screen.getByText('Map'));
    await waitForTexts('.pin-text', ['LAW 794 A4']);
    fireEvent.click(screen.getByText('Scheduler', { selector: 'button' }));
    await waitForClasses(['LAW 794']);
  });

  it('opens invites', async () => {
    await openSite('#/invite/abc');
    await screen.findByText(/^Login to add your friend's schedule/);
  });

  it('fits on phones', async () => {
    width = 400;
    await openSite();
    await waitForTexts('.tab-container .tab', [
      'Courses',
      'Combinations',
      'Calendar',
    ]);
    // Turns on the styles for phones
    expect(document.querySelector('.App.mobile')).not.toBeNull();
    fireEvent.click(screen.getByText('Combinations'));
    await waitForTexts('.CombinationContainer .Select > .text', [
      'Most Compact',
    ]);
    fireEvent.click(screen.getByText('Calendar'));
    await waitForClasses(['LAW 794']);

    // There is no room for these in the header
    const getMenu = (): string[] => getTexts('.drawer-outer.open .nav-button');
    expect(getMenu()).toEqual([]);
    expect(screen.queryByLabelText('Export', { selector: '.Header *' })).toBe(
      null
    );
    fireEvent.click(screen.getByLabelText('Menu'));
    await waitFor(() => expect(getMenu()).toEqual(['Scheduler', 'Map']));
    fireEvent.click(screen.getByLabelText('Export'));
    await screen.findByText('Copy CRNs to clipboard');

    fireEvent.click(screen.getByText('Map'));
    await waitForTexts('.pin-text', ['LAW 794 A4']);
    expect(getMenu()).toEqual([]);
  });
});
