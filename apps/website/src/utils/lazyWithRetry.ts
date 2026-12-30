import React from 'react';

import { exponentialBackoff } from './misc';
import { isOutdated, openNewVersion } from './newVersion';

const MAX_ATTEMPTS = 3;

/**
 * Like `React.lazy`, but tries again if the component's code can't be
 * downloaded, so that a brief connection drop doesn't show an error.
 * If that's because the website was updated, it opens the new version.
 * Render it inside a `<Suspense>` and an `<ErrorBoundary>`.
 */
export default function lazyWithRetry<Props>(
  load: () => Promise<{ default: React.ComponentType<Props> }>
): React.LazyExoticComponent<React.ComponentType<Props>> {
  return React.lazy(async () => {
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        return await load();
      } catch {
        if (await isOutdated()) {
          await openNewVersion();
          await new Promise(() => {
            // Never done, to keep showing the fallback until the page is gone
          });
        }
        await exponentialBackoff(attempt, { startingDelay: 1000 });
      }
    }
    return load();
  });
}
