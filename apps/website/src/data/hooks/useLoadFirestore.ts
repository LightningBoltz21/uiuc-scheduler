import { useEffect, useState } from 'react';

import { LoadingState } from '../../types';
import { exponentialBackoff } from '../../utils/misc';
import { isOutdated, openNewVersion } from '../../utils/newVersion';
import { loadFirestore } from '../firebase';

/**
 * Waits for Firestore to be downloaded.
 * This has to be loaded before any hook that uses Firestore.
 * Repeatedly tries again if the download fails.
 */
export default function useLoadFirestore(): LoadingState<null> {
  const [state, setState] = useState<LoadingState<null>>({ type: 'loading' });

  useEffect(() => {
    let isCancelled = false;

    async function load(): Promise<void> {
      for (let attempt = 1; !isCancelled; attempt++) {
        try {
          await loadFirestore();
          if (!isCancelled) setState({ type: 'loaded', result: null });
          return;
        } catch (err) {
          if (isCancelled) return;
          // The file is gone if the website was updated since this page opened
          if (await isOutdated()) {
            await openNewVersion();
            return;
          }
          setState({
            type: 'error',
            error: err instanceof Error ? err : new Error(String(err)),
            stillLoading: true,
            overview: String(err),
          });
        }
        await exponentialBackoff(attempt);
      }
    }
    // It handles its own errors
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    load();

    return (): void => {
      isCancelled = true;
    };
  }, []);

  return state;
}
