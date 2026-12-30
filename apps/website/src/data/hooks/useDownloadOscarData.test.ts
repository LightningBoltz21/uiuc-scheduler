import { act, renderHook, waitFor } from '@testing-library/react';
import axios from 'axios';

// `Oscar` and `beans/index` import each other, and only work in this order
import '../beans/Oscar';
import useDownloadOscarData from './useDownloadOscarData';
import { asMockFunction } from '../../utils/tests';

jest.mock('axios');

const TERM_DATA = {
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
  updatedAt: '2026-12-28T05:48:35.810Z',
  version: 3,
};

describe('useDownloadOscarData', () => {
  // The downloads that haven't finished yet, by file name
  let finish: Record<string, () => void> = {};
  // It looks for a saved copy first, so downloads don't start right away
  const waitForDownload = (file: string): Promise<void> =>
    waitFor(() => expect(finish[file]).toBeDefined());
  const finishDownload = async (file: string): Promise<void> => {
    await waitForDownload(file);
    await act(async () => {
      finish[file]?.();
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    finish = {};
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation(
      (url) =>
        new Promise((resolve) => {
          const file = url.replace(/^.*\//, '');
          finish[file] = (): void => resolve({ data: { ...TERM_DATA } });
        })
    );
  });

  const loadedTerm = (state: ReturnType<typeof useDownloadOscarData>): string =>
    state.type === 'loaded' ? state.result.term : state.type;

  it('shows a term again after leaving it for one that never loaded', async () => {
    const { result, rerender } = renderHook(
      ({ term }) => useDownloadOscarData(term),
      { initialProps: { term: '202702' } }
    );
    await finishDownload('202702.json');
    await waitFor(() => expect(loadedTerm(result.current)).toBe('202702'));

    rerender({ term: '202608' });
    expect(loadedTerm(result.current)).toBe('loading');
    await waitForDownload('202608.json');

    rerender({ term: '202702' });
    await finishDownload('202702.json');
    await waitFor(() => expect(loadedTerm(result.current)).toBe('202702'));

    // The other term finishing late doesn't replace it
    await finishDownload('202608.json');
    expect(loadedTerm(result.current)).toBe('202702');
  });

  it('loads another term that was crawled at the same moment', async () => {
    const { result, rerender } = renderHook(
      ({ term }) => useDownloadOscarData(term),
      { initialProps: { term: '202702' } }
    );
    await finishDownload('202702.json');
    await waitFor(() => expect(loadedTerm(result.current)).toBe('202702'));

    rerender({ term: '202608' });
    await finishDownload('202608.json');
    await waitFor(() => expect(loadedTerm(result.current)).toBe('202608'));
  });
});
