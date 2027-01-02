import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';

import { CrawlerTermData } from '../types';
import Oscar from './beans/Oscar';
import { SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY } from './sampleSchedule';
// The script runs in plain Node during the deploy, so it isn't TypeScript
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import * as script from '../../scripts/slimCourseData';

const { slimTermData, sampleTermData, slimDirectory } = script as {
  slimTermData: (data: CrawlerTermData) => CrawlerTermData;
  sampleTermData: (data: CrawlerTermData) => CrawlerTermData;
  slimDirectory: (directory: string) => void;
};

const termData: CrawlerTermData = {
  courses: {
    'CS 225': [
      'Data Structures &amp; Algorithms',
      {
        AL1: [
          '1',
          [[0, 'MWF', 'Hall 1', 0, ['Doe, J'], -1, -1, -1]],
          4,
          0,
          0,
          [],
          -1,
        ],
        AYA: [
          '2',
          [[1, 'T', 'Hall 2', 1, ['Roe, K'], -1, -1, -1]],
          4,
          1,
          0,
          [],
          -1,
        ],
      },
      [],
      'A long description that the website never shows.',
    ],
    'CS 591': ['Seminar', {}, [], null],
  },
  caches: {
    periods: ['1100 - 1150', '0900 - 1050'],
    dateRanges: [],
    scheduleTypes: ['Lecture', 'Laboratory'],
    campuses: [],
    attributes: [],
    gradeBases: [],
    locations: [
      { lat: 40.1, long: -88.2 },
      { lat: 40.2, long: -88.3 },
    ],
    finalDates: [],
    finalTimes: [],
    fullCourseNames: {},
  },
  updatedAt: '2026-12-28T05:48:35.810Z',
  version: 3,
};

// `dateRange` falls back to the current time, so pin it
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2027-01-01T12:00:00Z'));
});
afterEach(() => {
  jest.useRealTimers();
});

describe('slimTermData', () => {
  it('drops descriptions and keeps everything else', () => {
    const slimmed = slimTermData(termData);
    expect(JSON.stringify(slimmed)).not.toContain('long description');
    expect(slimmed.courses['CS 225']).toEqual(
      termData.courses['CS 225']?.slice(0, 3)
    );
    expect({ ...slimmed, courses: null }).toEqual({
      ...termData,
      courses: null,
    });
  });

  it('gives the website the same courses as the full data', () => {
    const full = new Oscar(termData, '202702');
    const slimmed = new Oscar(slimTermData(termData), '202702');
    expect(slimmed.courses).toEqual(full.courses);
    expect(slimmed.crnMap).toEqual(full.crnMap);
    expect(slimmed.courseMap['CS 225']?.sections).toHaveLength(2);
  });
});

describe('sampleTermData', () => {
  it('keeps only the sample courses', () => {
    const sample = sampleTermData(termData);
    expect(sample).toEqual({
      ...termData,
      courses: { 'CS 225': termData.courses['CS 225'] },
    });
  });
});

describe('early first-visit fetch in index.html', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slim-course-data-'));
    // Winter 2026-27 (202712) comes before Spring 2027 (202702)
    fs.writeFileSync(
      path.join(dir, 'index.json'),
      JSON.stringify({
        terms: [
          { term: '202712', name: 'Winter 2026-2027' },
          { term: '202702', name: 'Spring 2027' },
        ],
      })
    );
    fs.writeFileSync(path.join(dir, '202702.json'), JSON.stringify(termData));
    fs.writeFileSync(path.join(dir, '202712.json'), JSON.stringify(termData));
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><head><title>UIUC</title></head><body></body></html>'
    );
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const runInjectedScript = (options: {
    storage?: Record<string, string>;
    hash?: string;
    fetch?: (url: string) => Promise<unknown>;
  }): {
    fetched: string[];
    earlyData: Record<string, Promise<unknown>> | undefined;
  } => {
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf-8');
    const match = /<script id="early-course-data">([\s\S]*?)<\/script>/.exec(
      html
    );
    if (!match) throw new Error('early-course-data script was not injected');
    const fetched: string[] = [];
    const store = options.storage ?? {};
    const sandbox: Record<string, unknown> = {
      location: { hash: options.hash ?? '' },
      localStorage: {
        getItem: (key: string): string | null => store[key] ?? null,
      },
      fetch: (url: string): Promise<unknown> => {
        fetched.push(url);
        return options.fetch
          ? options.fetch(url)
          : Promise.resolve({ ok: true });
      },
    };
    sandbox['window'] = sandbox;
    vm.runInNewContext(match[1] ?? '', sandbox);
    return {
      fetched,
      earlyData: sandbox['earlyCourseData'] as
        | Record<string, Promise<unknown>>
        | undefined,
    };
  };

  it('starts downloading index.json and the newest sample file on a first visit', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    slimDirectory(dir);
    // Running it a second time replaces the tag instead of adding another
    slimDirectory(dir);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf-8');
    expect(html.match(/id="early-course-data"/g)).toHaveLength(1);

    const first = runInjectedScript({});
    expect(first.fetched).toEqual(['index.json', '202702.sample.json']);
    expect(Object.keys(first.earlyData ?? {})).toEqual([
      'index.json',
      '202702.sample.json',
    ]);

    // Returning visitors and invite links don't download the sample file
    const returning = runInjectedScript({
      storage: { [SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY]: '{"status":"seeded"}' },
    });
    expect(returning.fetched).toEqual([]);
    expect(returning.earlyData).toBeUndefined();

    const invite = runInjectedScript({ hash: '#/invite/abc123' });
    expect(invite.fetched).toEqual([]);
    expect(invite.earlyData).toBeUndefined();

    // Failed fetches settle to null instead of throwing unhandled rejections
    const offline = runInjectedScript({
      fetch: () => Promise.reject(new Error('offline')),
    });
    expect(await offline.earlyData?.['index.json']).toBeNull();
    expect(await offline.earlyData?.['202702.sample.json']).toBeNull();
  });
});
