import { act, renderHook, waitFor } from '@testing-library/react';

import * as firebase from '../firebase';
import * as misc from '../../utils/misc';
import useLoadFirestore from './useLoadFirestore';

describe('useLoadFirestore', () => {
  it('waits until Firestore is downloaded', async () => {
    let finish: () => void = () => undefined;
    jest.spyOn(firebase, 'loadFirestore').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { result } = renderHook(() => useLoadFirestore());
    expect(result.current.type).toBe('loading');

    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(result.current.type).toBe('loaded');
  });

  it('shows an error, and tries again, when the download fails', async () => {
    let tryAgain: () => void = () => undefined;
    jest.spyOn(misc, 'exponentialBackoff').mockReturnValue(
      new Promise((resolve) => {
        tryAgain = resolve;
      })
    );
    const load = jest
      .spyOn(firebase, 'loadFirestore')
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error('Loading chunk 10 failed.'));

    const { result } = renderHook(() => useLoadFirestore());
    await waitFor(() => expect(result.current.type).toBe('error'));
    expect(result.current).toMatchObject({ stillLoading: true });

    tryAgain();
    await waitFor(() => expect(result.current.type).toBe('loaded'));
    expect(load).toHaveBeenCalledTimes(2);
  });
});
