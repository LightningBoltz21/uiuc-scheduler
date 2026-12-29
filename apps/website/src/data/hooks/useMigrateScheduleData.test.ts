import { renderHook, waitFor } from '@testing-library/react';

import { asMockFunction, disableLogging } from '../../utils/tests';
import useMigrateScheduleData from './useMigrateScheduleData';
import {
  AnyScheduleData,
  defaultScheduleData,
  LATEST_SCHEDULE_DATA_VERSION,
  ScheduleData,
} from '../types';
import * as migrations from '../migrations';

describe('useMigrateScheduleData', () => {
  // Tests that a new visitor gets the default data,
  // moving the return value from loading to loaded
  it('starts a new visitor on the default data', async () => {
    type HookProps = {
      rawScheduleData: AnyScheduleData | null;
    };
    const setRawScheduleDataMock = jest.fn();
    const { result, rerender } = renderHook(
      ({ rawScheduleData }: HookProps) =>
        useMigrateScheduleData({
          setRawScheduleData: setRawScheduleDataMock,
          rawScheduleData,
        }),
      {
        initialProps: {
          rawScheduleData: null,
        } as HookProps,
      }
    );

    expect(result.current).toEqual({ type: 'loading' });
    await waitFor(() => {
      expect(setRawScheduleDataMock).toBeCalledTimes(1);
      expect(setRawScheduleDataMock).toBeCalledWith(defaultScheduleData);
    });

    // Running the hook with the updated schedule data
    // (simulating the results of setting the state)
    // should result in it returning 'loaded'.
    const scheduleData: ScheduleData = { terms: {}, version: 3 };
    rerender({ rawScheduleData: scheduleData });
    await waitFor(() => expect(result.current.type).toEqual('loaded'));
    expect(result.current).toEqual({
      type: 'loaded',
      result: {
        scheduleData,
        setScheduleData: expect.any(Function) as unknown,
      },
    });
  });

  // Tests that the hook skips migrations if not needed.
  // This test will need to be updated whenever adding migrations.
  it('skips migration if not needed', async () => {
    const setRawScheduleDataMock = jest.fn();
    const { result } = renderHook(() =>
      useMigrateScheduleData({
        setRawScheduleData: setRawScheduleDataMock,
        rawScheduleData: {
          terms: {
            '202108': {
              versions: {
                sv_48RC7kqO7YDiBK66qXOd: {
                  name: 'Primary',
                  createdAt: '2021-09-16T00:00:46.191Z',
                  friends: {},
                  schedule: {
                    desiredCourses: ['CS 1100', 'CS 1331'],
                    pinnedCrns: [
                      '87695',
                      '82294',
                      '88999',
                      '90769',
                      '89255',
                      '94424',
                    ],
                    excludedCrns: ['95199'],
                    events: [],
                    colorMap: { 'CS 1100': '#0062B1', 'CS 1331': '#194D33' },
                    sortingOptionIndex: 0,
                  },
                },
              },
            },
          },
          version: 3,
        },
      })
    );

    const expectedScheduleData = {
      terms: {
        '202108': {
          versions: {
            sv_48RC7kqO7YDiBK66qXOd: {
              name: 'Primary',
              createdAt: '2021-09-16T00:00:46.191Z',
              schedule: {
                desiredCourses: ['CS 1100', 'CS 1331'],
                pinnedCrns: [
                  '87695',
                  '82294',
                  '88999',
                  '90769',
                  '89255',
                  '94424',
                ],
                excludedCrns: ['95199'],
                events: [],
                colorMap: { 'CS 1100': '#0062B1', 'CS 1331': '#194D33' },
                sortingOptionIndex: 0,
              },
              friends: {},
            },
          },
        },
      },
      version: 3,
    };

    // The callback shouldn't have been invoked,
    // but the data returned should still be the latest version
    await waitFor(() => expect(result.current.type).toEqual('loaded'));
    expect(setRawScheduleDataMock).toBeCalledTimes(0);
    expect(expectedScheduleData.version).toEqual(LATEST_SCHEDULE_DATA_VERSION);
    expect(result.current).toEqual({
      type: 'loaded',
      result: {
        scheduleData: expectedScheduleData,
        setScheduleData: expect.any(Function) as unknown,
      },
    });
  });

  // Tests that an error during migration causes an error return value
  it('returns an error if one occurred during migration', async () => {
    // Override the default behavior of `migrateScheduleData`
    // to always throw an error
    jest.spyOn(migrations, 'default');
    asMockFunction(migrations.default).mockImplementation(() => {
      throw new Error('forced test error');
    });

    // Disable console.* commands for this test
    // since it purposefully causes errors
    disableLogging();

    type HookProps = {
      rawScheduleData: AnyScheduleData | null;
    };
    const setRawScheduleDataMock = jest.fn();
    const { result } = renderHook(
      ({ rawScheduleData }: HookProps) =>
        useMigrateScheduleData({
          setRawScheduleData: setRawScheduleDataMock,
          rawScheduleData,
        }),
      {
        initialProps: {
          rawScheduleData: null,
        } as HookProps,
      }
    );

    await waitFor(() => expect(result.current.type).toEqual('error'));
    expect(setRawScheduleDataMock).toBeCalledTimes(0);
    expect(result.current).toEqual(
      expect.objectContaining({
        type: 'error',
        stillLoading: false,
        // Other fields ignored
      })
    );
  });
});
