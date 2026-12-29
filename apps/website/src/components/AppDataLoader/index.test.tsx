import React, { useContext } from 'react';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';

import AppDataLoader from '.';
import { ScheduleContext } from '../../contexts';
import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { asMockFunction } from '../../utils/tests';

jest.mock('axios');
jest.mock('../../data/hooks/useFirebaseAuth');
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.ReactElement => <div>{children}</div>,
  SkeletonContent: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.ReactElement => <div>{children}</div>,
}));

const TERM_DATA = {
  courses: { 'CS 225': ['Data Structures', {}, []] },
  caches: {
    periods: [],
    dateRanges: [],
    scheduleTypes: [],
    campuses: [],
    attributes: [],
    gradeBases: [],
    locations: [],
    finalDates: [],
    finalTimes: [],
  },
  updatedAt: '2026-12-28T05:48:35.810Z',
  version: 3,
};

function CourseCount(): React.ReactElement {
  const [{ oscar }] = useContext(ScheduleContext);
  return <div>{oscar.courses.length} course loaded</div>;
}

// eslint-disable-next-line jest/unbound-method
const mockGet = asMockFunction(axios.get);

const requestedUrls = (): unknown[] =>
  mockGet.mock.calls.map(([url]) => url.replace(/^.*\//, ''));

// The sample courses are only for a first visit, like this one
const DOWNLOADS = ['index.json', '202702.sample.json', '202702.json'];

describe('AppDataLoader', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockGet.mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith('/index.json')
          ? { terms: [{ term: '202702', name: 'Spring 2027' }] }
          : TERM_DATA,
      })
    );
  });

  it('downloads the course data while the account is loading', async () => {
    asMockFunction(useFirebaseAuth).mockReturnValue({ type: 'loading' });
    const app = (
      <AppDataLoader>
        <CourseCount />
      </AppDataLoader>
    );
    const { rerender } = render(app);
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });
    expect(requestedUrls()).toEqual(DOWNLOADS);
    expect(screen.queryByText('1 course loaded')).toBeNull();

    // Once the account is ready, the data is used without another download
    asMockFunction(useFirebaseAuth).mockReturnValue({
      type: 'loaded',
      result: { type: 'signedOut' },
    });
    rerender(
      <AppDataLoader>
        <CourseCount />
      </AppDataLoader>
    );
    await screen.findByText('1 course loaded');
    expect(requestedUrls()).toEqual(DOWNLOADS);
  });
});
