import { act, renderHook, waitFor } from '@testing-library/react';
import axios, { AxiosRequestConfig } from 'axios';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../beans/Oscar';
import useDownloadOscarData from './useDownloadOscarData';
import useDownloadTerms from './useDownloadTerms';
import { Term } from '../../types';
import { exponentialBackoff, sleep } from '../../utils/misc';
import { asMockFunction } from '../../utils/tests';

jest.mock('axios');
jest.mock('../../utils/misc', () => ({
  ...jest.requireActual<Record<string, unknown>>('../../utils/misc'),
  exponentialBackoff: jest.fn(),
}));

const EMPTY_TERM_DATA = {
  courses: {},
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
  version: 3,
};
const OLD_DATA = { ...EMPTY_TERM_DATA, updatedAt: '2026-12-21T00:00:00.000Z' };
const NEW_DATA = { ...EMPTY_TERM_DATA, updatedAt: '2026-12-28T00:00:00.000Z' };
const SPRING = { term: '202702', name: 'Spring 2027' };
const FALL = { term: '202708', name: 'Fall 2027' };

// jsdom doesn't have these parts of the browser
class FakeResponse {
  headers: Map<string, string>;

  constructor(
    private text: string,
    { headers }: { headers?: Record<string, string> } = {}
  ) {
    this.headers = new Map(Object.entries(headers ?? {}));
  }

  json(): Promise<unknown> {
    return Promise.resolve(JSON.parse(this.text));
  }
}

describe('saved course data', () => {
  /** The browser's saved copies, by file name */
  const saved = new Map<string, FakeResponse>();
  /** The downloads that were started, from first to last */
  let downloads: {
    file: string;
    etag: string | undefined;
    finish: (response: unknown) => void;
    fail: (error: Error) => void;
  }[] = [];
  const getFileName = (url: string): string => url.replace(/^.*\//, '');

  beforeEach(() => {
    saved.clear();
    downloads = [];
    const cache = {
      match: (url: string): Promise<FakeResponse | undefined> =>
        Promise.resolve(saved.get(getFileName(url))),
      put: (url: string, response: FakeResponse): Promise<void> => {
        saved.set(getFileName(url), response);
        return Promise.resolve();
      },
    };
    Object.assign(window, {
      caches: { open: () => Promise.resolve(cache) },
      Response: FakeResponse,
    });
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation(
      (url: string, config?: AxiosRequestConfig) =>
        new Promise((resolve, reject) => {
          const headers = config?.headers as Record<string, string>;
          const etag = headers['If-None-Match'];
          const file = getFileName(url);
          downloads.push({ file, etag, finish: resolve, fail: reject });
        })
    );
    asMockFunction(exponentialBackoff).mockResolvedValue(undefined);
  });

  const save = (file: string, data: unknown): void => {
    const headers = { ETag: 'old' };
    saved.set(file, new FakeResponse(JSON.stringify(data), { headers }));
  };
  const waitForDownload = async (count: number): Promise<void> => {
    await waitFor(() => expect(downloads).toHaveLength(count));
  };
  const finishLast = async (
    response: { status: number; data?: unknown } | Error
  ): Promise<void> => {
    await act(async () => {
      const download = downloads[downloads.length - 1];
      if (response instanceof Error) download?.fail(response);
      else {
        const responseText = JSON.stringify(response.data);
        const headers = { etag: 'new' };
        download?.finish({ ...response, headers, request: { responseText } });
      }
      await Promise.resolve();
    });
  };

  describe('useDownloadOscarData', () => {
    const FILE = '202702.json';
    const getUpdatedAt = (
      state: ReturnType<typeof useDownloadOscarData>
    ): string =>
      state.type === 'loaded'
        ? state.result.updatedAt.toISOString()
        : state.type;
    const render = (): { current: ReturnType<typeof useDownloadOscarData> } =>
      renderHook(() => useDownloadOscarData('202702')).result;
    /** Starts with saved data, and waits until it is shown */
    const renderSaved = async (): Promise<ReturnType<typeof render>> => {
      save(FILE, OLD_DATA);
      const result = render();
      await waitForDownload(1);
      await waitFor(() =>
        expect(getUpdatedAt(result.current)).toBe(OLD_DATA.updatedAt)
      );
      return result;
    };

    it('is shown until the newest data is downloaded', async () => {
      const result = await renderSaved();
      expect(downloads[0]?.etag).toBe('old');

      await finishLast({ status: 200, data: NEW_DATA });
      await waitFor(() =>
        expect(getUpdatedAt(result.current)).toBe(NEW_DATA.updatedAt)
      );
      // This is what the next visit starts with
      expect(await saved.get(FILE)?.json()).toEqual(NEW_DATA);
      expect(saved.get(FILE)?.headers.get('ETag')).toBe('new');
    });

    it('stays if it is still the newest', async () => {
      const result = await renderSaved();
      const before = result.current;
      await finishLast({ status: 304 });
      expect(result.current).toBe(before);
      expect(await saved.get(FILE)?.json()).toEqual(OLD_DATA);
    });

    describe('with a hash', () => {
      const renderHashed = async (): Promise<ReturnType<typeof render>> => {
        save(FILE, { ...OLD_DATA, hash: 'old' });
        const result = render();
        await waitForDownload(1);
        expect(downloads[0]?.file).toBe('index.json');
        return result;
      };
      const getTerms = (hash: string): { terms: Term[] } => ({
        terms: [
          { ...FALL, hash: 'other' },
          { ...SPRING, hash },
        ],
      });

      it('is not downloaded again if the list has the same one', async () => {
        const result = await renderHashed();
        await finishLast({ status: 200, data: getTerms('old') });
        await act(() => sleep({ amount_ms: 20 }));
        expect(downloads).toHaveLength(1);
        expect(getUpdatedAt(result.current)).toBe(OLD_DATA.updatedAt);
      });

      it('is downloaded if the list has another one', async () => {
        const result = await renderHashed();
        await finishLast({ status: 200, data: getTerms('new') });
        await waitForDownload(2);
        expect(downloads[1]).toMatchObject({ file: FILE, etag: 'old' });
        await finishLast({ status: 200, data: { ...NEW_DATA, hash: 'new' } });
        await waitFor(() =>
          expect(getUpdatedAt(result.current)).toBe(NEW_DATA.updatedAt)
        );
      });

      it('is checked itself if there is no list', async () => {
        await renderHashed();
        await finishLast(new Error('Network Error'));
        await waitForDownload(2);
        expect(downloads[1]).toMatchObject({ file: FILE, etag: 'old' });
      });
    });

    it('stays usable without a connection', async () => {
      const result = await renderSaved();
      await finishLast(new Error('Network Error'));
      // It keeps trying in the background
      await waitForDownload(2);
      expect(getUpdatedAt(result.current)).toBe(OLD_DATA.updatedAt);
      expect(downloads[1]?.etag).toBe('old');
    });

    it.each([
      ['there is none', undefined],
      ['it has another format', { courses: {} }],
    ])('is skipped if %s', async (_, data) => {
      if (data !== undefined) save(FILE, data);
      const result = render();
      await waitForDownload(1);
      expect(result.current.type).toBe('loading');
      expect(downloads[0]?.etag).toBeUndefined();
      await finishLast({ status: 200, data: NEW_DATA });
      await waitFor(() =>
        expect(getUpdatedAt(result.current)).toBe(NEW_DATA.updatedAt)
      );
    });

    it('downloads everything again after broken data', async () => {
      const result = render();
      await waitForDownload(1);
      await finishLast({ status: 200, data: { courses: {} } });
      await waitForDownload(2);
      expect(downloads[1]?.etag).toBeUndefined();
      await finishLast({ status: 200, data: NEW_DATA });
      await waitFor(() =>
        expect(getUpdatedAt(result.current)).toBe(NEW_DATA.updatedAt)
      );
    });

    it('works in browsers that cannot save files', async () => {
      Object.assign(window, { caches: undefined });
      const result = render();
      await waitForDownload(1);
      await finishLast({ status: 200, data: NEW_DATA });
      await waitFor(() =>
        expect(getUpdatedAt(result.current)).toBe(NEW_DATA.updatedAt)
      );
    });
  });

  describe('useDownloadTerms', () => {
    const getTerms = (state: ReturnType<typeof useDownloadTerms>): string =>
      state.type === 'loaded'
        ? state.result.map(({ term }) => term).join()
        : state.type;
    const render = (): { current: ReturnType<typeof useDownloadTerms> } =>
      renderHook(() => useDownloadTerms()).result;
    /** Starts with a saved list, and waits until it is shown */
    const renderSaved = async (): Promise<ReturnType<typeof render>> => {
      save('index.json', { terms: [SPRING] });
      const result = render();
      await waitForDownload(1);
      await waitFor(() => expect(getTerms(result.current)).toBe('202702'));
      return result;
    };

    it('is shown until the newest list is downloaded', async () => {
      const result = await renderSaved();
      await finishLast({ status: 200, data: { terms: [SPRING, FALL] } });
      await waitFor(() =>
        expect(getTerms(result.current)).toBe('202708,202702')
      );
    });

    it('stays usable without a connection', async () => {
      const result = await renderSaved();
      await finishLast(new Error('Network Error'));
      await waitForDownload(2);
      expect(getTerms(result.current)).toBe('202702');
    });

    it('shows an error if there is no saved list or connection', async () => {
      const result = render();
      await waitForDownload(1);
      await finishLast(new Error('Network Error'));
      await waitFor(() => expect(result.current.type).toBe('error'));
    });
  });
});
