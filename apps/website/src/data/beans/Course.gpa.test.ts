import fs from 'fs';
import path from 'path';

import Oscar from './Oscar';
import { CrawlerCourse, CrawlerTermData } from '../../types';
// The script runs in plain Node, so it isn't TypeScript
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { groupBySubject as group } from '../../../scripts/splitGpa';

const groupBySubject = group as (
  gpaData: Record<string, unknown>
) => Record<string, Record<string, unknown>>;

const makeCourse = (instructor: string): CrawlerCourse => [
  'Title',
  {
    A: ['1', [[0, 'M', 'Hall', 0, [instructor], -1, -1, -1]], 3, 0, 0, [], -1],
  },
  undefined,
  null,
];

// The module remembers downloads, so each test uses its own subjects
function makeOscar(courseIds: string[], instructor = 'Doe, J'): Oscar {
  const data: CrawlerTermData = {
    courses: Object.fromEntries(
      courseIds.map((id) => [id, makeCourse(instructor)])
    ),
    caches: {
      periods: ['0900 - 0950'],
      dateRanges: [],
      scheduleTypes: ['Lecture'],
      campuses: [],
      attributes: [],
      gradeBases: [],
      locations: [],
      finalDates: [],
      finalTimes: [],
      fullCourseNames: {},
    },
    updatedAt: '2026-12-28T05:48:35.810Z',
    version: 3,
  };
  return new Oscar(data, '202702');
}

const respond = (status: number, body: unknown = {}): Response =>
  ({
    status,
    ok: status === 200,
    json: () => Promise.resolve(body),
  } as Response);

describe('Course.fetchGpa', () => {
  const originalFetch = global.fetch;
  let mockFetch: jest.Mock<Promise<Response>, [string]>;
  beforeEach(() => {
    mockFetch = jest.fn();
    global.fetch = mockFetch as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('downloads each subject once', async () => {
    mockFetch.mockImplementation((url) =>
      Promise.resolve(
        respond(
          200,
          url.endsWith('/gpa/CS.json')
            ? {
                'CS 225': [
                  { last: 'Doe', first: 'Jane', gpa: 3 },
                  { last: 'Roe', first: 'Kim', gpa: 2 },
                ],
                'CS 233': [{ last: 'Roe', first: 'Kim', gpa: 2.5 }],
              }
            : { 'MATH 241': [{ last: 'Roe', first: 'Kim', gpa: 3.5 }] }
        )
      )
    );
    const { courses } = makeOscar(['CS 225', 'CS 233', 'MATH 241']);
    expect(await Promise.all(courses.map((c) => c.fetchGpa()))).toEqual([
      { averageGpa: 2.5, 'Doe, J': 3 },
      { averageGpa: 2.5 },
      { averageGpa: 3.5 },
    ]);
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      '/gpa/CS.json',
      '/gpa/MATH.json',
    ]);
  });

  it('averages all grades, not all instructors', async () => {
    mockFetch.mockResolvedValue(
      respond(200, {
        'STAT 107': [
          { last: 'Doe', first: 'Jane', gpa: 3.5, students: 900 },
          { last: 'Doe', first: 'John', gpa: 2.5, students: 100 },
          { last: 'Roe', first: 'Kim', gpa: 2, students: 1000 },
        ],
      })
    );
    const [first] = makeOscar(['STAT 107']).courses;
    expect(await first?.fetchGpa()).toEqual({
      averageGpa: 2.7,
      // Both could be "Doe, J"
      'Doe, J': 3.4,
    });
  });

  it('finds instructors whose long last name is cut off', async () => {
    mockFetch.mockResolvedValue(
      respond(200, {
        'BIOE 100': [{ last: 'Fagen-Ulmschnei', first: 'Wade A', gpa: 3.2 }],
      })
    );
    const [first] = makeOscar(['BIOE 100'], 'Fagen-Ulmschneider, W').courses;
    expect(await first?.fetchGpa()).toEqual({
      averageGpa: 3.2,
      'Fagen-Ulmschneider, W': 3.2,
    });
  });

  it('has no GPA for a subject without a file, and does not ask again', async () => {
    mockFetch.mockResolvedValue(respond(404));
    const [first] = makeOscar(['ZZZ 100']).courses;
    expect(await first?.fetchGpa()).toEqual({});
    expect(await first?.fetchGpa()).toEqual({});
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed download', async () => {
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    mockFetch.mockResolvedValueOnce(respond(503));
    mockFetch.mockResolvedValueOnce(
      respond(200, { 'PHYS 211': [{ last: 'Doe', first: 'J', gpa: 3 }] })
    );
    const [first] = makeOscar(['PHYS 211']).courses;
    expect(await first?.fetchGpa()).toEqual({});
    expect(await first?.fetchGpa()).toEqual({});
    expect(await first?.fetchGpa()).toEqual({ averageGpa: 3, 'Doe, J': 3 });
  });
});

describe('public/gpa', () => {
  it('matches public/gpa.json (run scripts/splitGpa.js if not)', () => {
    const publicDirectory = path.join(__dirname, '../../../public');
    const read = (file: string): Record<string, unknown> =>
      JSON.parse(
        fs.readFileSync(path.join(publicDirectory, file), 'utf-8')
      ) as Record<string, unknown>;
    const files = fs.readdirSync(path.join(publicDirectory, 'gpa'));
    const split = Object.fromEntries(
      files.map((file) => [file.replace('.json', ''), read(`gpa/${file}`)])
    );
    expect(split).toEqual(groupBySubject(read('gpa.json')));
  });
});
