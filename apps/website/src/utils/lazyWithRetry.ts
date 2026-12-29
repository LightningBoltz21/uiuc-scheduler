import React from 'react';

import { exponentialBackoff } from './misc';

const MAX_ATTEMPTS = 3;

/**
 * Like `React.lazy`, but tries again if the component's code can't be
 * downloaded, so that a brief connection drop doesn't show an error.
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
        await exponentialBackoff(attempt, { startingDelay: 1000 });
      }
    }
    return load();
  });
}
