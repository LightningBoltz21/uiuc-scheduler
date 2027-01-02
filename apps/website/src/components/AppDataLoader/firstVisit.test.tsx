import React, { useContext } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';

import AppDataLoader from '.';
import { ScheduleContext } from '../../contexts';
import { CRAWLER_BASE_URL } from '../../constants';
import { SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY } from '../../data/sampleSchedule';
import { asMockFunction } from '../../utils/tests';
import {
  makeCourse,
  makeMeeting,
  makeSection,
  makeTermData,
  NINE_AM,
  TEN_AM,
} from '../../utils/testOscar';

jest.mock('axios');
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));

const SAMPLE_COURSES = {
  'CS 124': makeCourse('A', {
    A: makeSection('1', [makeMeeting(NINE_AM, 'MW')]),
  }),
  'RHET 105': makeCourse('B', {
    A: makeSection('2', [makeMeeting(NINE_AM, 'TR')]),
  }),
  'PSYC 100': makeCourse('C', {
    A: makeSection('3', [makeMeeting(TEN_AM, 'MW')]),
  }),
  'CHEM 102': makeCourse('D', {
    A: makeSection('4', [makeMeeting(TEN_AM, 'TR')]),
  }),
};
const OTHER_COURSE = {
  'AAA 101': makeCourse('Other', { A: makeSection('5', []) }),
};

const TERMS = {
  terms: [
    { term: '202702', name: 'Spring 2027' },
    { term: '202608', name: 'Fall 2026' },
  ],
};

let setTerm: (next: string) => void;
function Screen(): React.ReactElement {
  const [{ term, oscar, desiredCourses, pinnedCrns }, setters] =
    useContext(ScheduleContext);
  setTerm = setters.setTerm;
  return (
    <div>
      {`${term}: ${oscar.courses.length} courses ` +
        `(${oscar.isPartial ? 'only the samples' : 'all'}), ` +
        `schedule: ${desiredCourses.join()} ${pinnedCrns.join()}`}
    </div>
  );
}

const app = (
  <AppDataLoader>
    <Screen />
  </AppDataLoader>
);

// Downloads by file name, which the tests answer by hand
let downloads: Record<
  string,
  { answer: (data: unknown) => void; fail: () => void }
> = {};
async function finish(
  file: string,
  how: (download: (typeof downloads)[string]) => void
): Promise<void> {
  await waitFor(() => expect(Object.keys(downloads)).toContain(file));
  await act(async () => {
    how(downloads[file] as (typeof downloads)[string]);
    await Promise.resolve();
  });
}

const SEEDED = 'schedule: CS 124,RHET 105,PSYC 100,CHEM 102 1,2,3,4';

describe('a first visit', () => {
  beforeEach(() => {
    window.localStorage.clear();
    downloads = {};
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation(
      (url) =>
        new Promise((resolve, reject) => {
          downloads[url.replace(/^.*\//, '')] = {
            answer: (data): void => resolve({ data }),
            fail: (): void => reject(new Error('Network Error')),
          };
        })
    );
  });

  const answerIndex = (): Promise<void> =>
    finish('index.json', ({ answer }) => answer(TERMS));
  const answerWholeTerm = (): Promise<void> =>
    finish('202702.json', ({ answer }) =>
      answer(makeTermData({ ...OTHER_COURSE, ...SAMPLE_COURSES }))
    );

  it('starts with the sample courses while the term is loading', async () => {
    render(app);
    await answerIndex();
    await finish('202702.sample.json', ({ answer }) =>
      answer(makeTermData(SAMPLE_COURSES))
    );
    await screen.findByText(`202702: 4 courses (only the samples), ${SEEDED}`);

    // The schedule stays the same when the whole term arrives
    await answerWholeTerm();
    await screen.findByText(`202702: 5 courses (all), ${SEEDED}`);
  });

  it('works without the sample file', async () => {
    render(app);
    await answerIndex();
    await finish('202702.sample.json', ({ fail }) => fail());
    screen.getByText('skeleton');
    await answerWholeTerm();
    await screen.findByText(`202702: 5 courses (all), ${SEEDED}`);
  });

  it('works if the sample file arrives last', async () => {
    render(app);
    await answerIndex();
    await answerWholeTerm();
    await finish('202702.sample.json', ({ answer }) =>
      answer(makeTermData(SAMPLE_COURSES))
    );
    await screen.findByText(`202702: 5 courses (all), ${SEEDED}`);
  });

  it('waits for the term if there are too few sample courses', async () => {
    render(app);
    await answerIndex();
    await finish('202702.sample.json', ({ answer }) =>
      answer(makeTermData({ 'CS 124': SAMPLE_COURSES['CS 124'] }))
    );
    screen.getByText('skeleton');
  });

  it("never shows one term's sample courses for another", async () => {
    render(app);
    await answerIndex();
    await finish('202702.sample.json', ({ answer }) =>
      answer(makeTermData(SAMPLE_COURSES))
    );
    await screen.findByText(`202702: 4 courses (only the samples), ${SEEDED}`);

    act(() => setTerm('202608'));
    screen.getByText('skeleton');
    await finish('202608.json', ({ answer }) =>
      answer(makeTermData(OTHER_COURSE))
    );
    await screen.findByText('202608: 1 courses (all), schedule:');
  });

  it('is over once there is a schedule', async () => {
    window.localStorage.setItem(
      SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY,
      JSON.stringify({ status: 'cleared' })
    );
    render(app);
    await answerIndex();
    await answerWholeTerm();
    await screen.findByText('202702: 5 courses (all), schedule:');
    expect(Object.keys(downloads)).not.toContain('202702.sample.json');
  });

  it("waits for the term if the user's schedule has other courses", async () => {
    // A schedule from before there were sample courses
    window.localStorage.setItem(
      'schedule-data-dev',
      JSON.stringify({
        version: 3,
        terms: {
          '202702': {
            versions: {
              mine: {
                name: 'Primary',
                createdAt: '2026-12-01T00:00:00.000Z',
                friends: {},
                schedule: {
                  desiredCourses: ['AAA 101'],
                  pinnedCrns: [],
                  excludedCrns: [],
                  events: [],
                  colorMap: {},
                  sortingOptionIndex: 0,
                },
              },
            },
          },
        },
      })
    );
    render(app);
    await answerIndex();
    await finish('202702.sample.json', ({ answer }) =>
      answer(makeTermData(SAMPLE_COURSES))
    );
    screen.getByText('skeleton');
    await answerWholeTerm();
    await screen.findByText('202702: 5 courses (all), schedule: AAA 101');
  });

  it('uses downloads that index.html already started', async () => {
    const makeResponse = (data: unknown): Response =>
      ({
        ok: true,
        text: (): Promise<string> => Promise.resolve(JSON.stringify(data)),
        json: (): Promise<unknown> => Promise.resolve(data),
        headers: new Map<string, string>(),
      } as unknown as Response);
    const earlyStore = window as Window & {
      earlyCourseData?: Record<string, Promise<Response | null>>;
    };
    earlyStore.earlyCourseData = {
      [`${CRAWLER_BASE_URL}/index.json`]: Promise.resolve(makeResponse(TERMS)),
      [`${CRAWLER_BASE_URL}/202702.sample.json`]: Promise.resolve(
        makeResponse(makeTermData(SAMPLE_COURSES))
      ),
    };

    try {
      render(app);
      await screen.findByText(
        `202702: 4 courses (only the samples), ${SEEDED}`
      );
      expect(Object.keys(downloads)).toEqual(['202702.json']);
    } finally {
      delete earlyStore.earlyCourseData;
    }
  });
});
