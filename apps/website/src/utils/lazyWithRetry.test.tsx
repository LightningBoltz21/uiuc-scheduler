import React, { Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';

import ErrorBoundary from '../components/ErrorBoundary';
import lazyWithRetry from './lazyWithRetry';
import * as misc from './misc';
import * as newVersion from './newVersion';
import { disableLogging } from './tests';

function Loaded(): React.ReactElement {
  return <div>loaded</div>;
}

function renderLazy(load: () => Promise<{ default: typeof Loaded }>): void {
  const Lazy = lazyWithRetry(load);
  render(
    <ErrorBoundary fallback={(): string => 'failed'}>
      <Suspense fallback="loading">
        <Lazy />
      </Suspense>
    </ErrorBoundary>
  );
}

describe('lazyWithRetry', () => {
  beforeEach(() => {
    jest.spyOn(misc, 'exponentialBackoff').mockResolvedValue(undefined);
  });

  it('shows the fallback and then the component', async () => {
    const load = jest.fn(() => Promise.resolve({ default: Loaded }));
    renderLazy(load);
    expect(screen.queryByText('loading')).not.toBeNull();
    await screen.findByText('loaded');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries again when the download fails', async () => {
    const load = jest
      .fn(() => Promise.resolve({ default: Loaded }))
      .mockRejectedValueOnce(new Error('Loading chunk 10 failed.'));
    renderLazy(load);
    await screen.findByText('loaded');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('gives up after 3 failed downloads', async () => {
    disableLogging();
    const load = jest.fn(() =>
      Promise.reject(new Error('Loading chunk 10 failed.'))
    );
    renderLazy(load);
    await screen.findByText('failed');
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('opens the new version if the website was updated', async () => {
    jest.spyOn(newVersion, 'isOutdated').mockResolvedValue(true);
    const openNewVersion = jest
      .spyOn(newVersion, 'openNewVersion')
      .mockResolvedValue(undefined);
    const load = jest.fn(() =>
      Promise.reject(new Error('Loading chunk 10 failed.'))
    );
    renderLazy(load);
    await waitFor(() => expect(openNewVersion).toHaveBeenCalledTimes(1));
    // It doesn't show an error in the meantime
    screen.getByText('loading');
    expect(load).toHaveBeenCalledTimes(1);
  });
});
