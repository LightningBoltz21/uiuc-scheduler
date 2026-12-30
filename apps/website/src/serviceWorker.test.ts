import fs from 'fs';
import path from 'path';

import { openNewVersion } from './utils/newVersion';

const SITE = 'https://example.com/';
const code = fs.readFileSync(
  path.join(__dirname, '../public/service-worker.js'),
  'utf-8'
);

const makePage = (version: string): string =>
  `<link href="./static/css/main.${version}.css" rel="stylesheet">` +
  `<script defer="defer" src="./static/js/main.${version}.js"></script>`;

// Small imitations of the parts of the browser that the service worker uses
class FakeResponse {
  type = 'basic';

  status: number;

  constructor(private body: string, options: { status?: number } = {}) {
    this.status = options.status ?? 200;
  }

  get ok(): boolean {
    return this.status < 300;
  }

  text(): Promise<string> {
    return Promise.resolve(this.body);
  }

  clone(): FakeResponse {
    return new FakeResponse(this.body, { status: this.status });
  }
}

type FakeRequest = string | { url: string };
type Answer = { body: string; status?: number; delay?: number } | 'offline';
type FetchEvent = {
  request: { method: string; mode: string; url: string };
  respondWith: (response: Promise<FakeResponse>) => void;
  waitUntil: (work: Promise<unknown>) => void;
};

/** Starts the service worker on a website with the given files */
function startServiceWorker(site: Record<string, Answer>): {
  saved: Map<string, string>;
  downloads: string[];
  caches: { open: (name: string) => Promise<unknown> };
  install: () => Promise<void>;
  open: (
    url: string,
    options?: { mode?: string; method?: string }
  ) => Promise<string | null>;
} {
  const saved = new Map<string, string>();
  const downloads: string[] = [];
  const listeners: Record<string, (event: FetchEvent) => void> = {};
  const getUrl = (request: FakeRequest): string =>
    typeof request === 'string' ? request : request.url;

  const fakeFetch = async (request: FakeRequest): Promise<FakeResponse> => {
    const url = getUrl(request);
    downloads.push(url);
    const answer = site[url] ?? { body: 'Not found', status: 404 };
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    await new Promise((resolve) => {
      setTimeout(resolve, answer.delay ?? 0);
    });
    return new FakeResponse(answer.body, { status: answer.status ?? 200 });
  };
  const cache = {
    match: (request: FakeRequest): Promise<FakeResponse | undefined> => {
      const body = saved.get(getUrl(request));
      return Promise.resolve(
        body === undefined ? undefined : new FakeResponse(body)
      );
    },
    put: async (
      request: FakeRequest,
      response: FakeResponse
    ): Promise<void> => {
      saved.set(getUrl(request), await response.text());
    },
    keys: (): Promise<{ url: string }[]> =>
      Promise.resolve(Array.from(saved.keys(), (url) => ({ url }))),
    delete: (request: FakeRequest): Promise<boolean> =>
      Promise.resolve(saved.delete(new URL(getUrl(request), SITE).href)),
  };
  const self = {
    registration: { scope: SITE },
    skipWaiting: (): void => undefined,
    addEventListener: (
      type: string,
      listener: (event: FetchEvent) => void
    ): void => {
      listeners[type] = listener;
    },
  };
  // A cache with another name than the one of the service worker is empty
  let cacheName: string | undefined;
  const emptyCache = { delete: (): Promise<boolean> => Promise.resolve(false) };
  const caches = {
    open: (name: string): Promise<unknown> => {
      cacheName ??= name;
      return Promise.resolve(name === cacheName ? cache : emptyCache);
    },
  };
  // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
  const run = new Function('self', 'caches', 'fetch', 'Response', code);
  run(self, caches, fakeFetch, FakeResponse);

  const dispatch = async (
    type: string,
    request: FetchEvent['request']
  ): Promise<string | null> => {
    const work: Promise<unknown>[] = [];
    let response: Promise<FakeResponse> | null = null;
    listeners[type]?.({
      request,
      respondWith: (value): void => {
        response = value;
      },
      waitUntil: (value) => work.push(value),
    });
    const body =
      response && (await (await (response as Promise<FakeResponse>)).text());
    // More work can be added while waiting for the rest
    for (let i = 0; i < work.length; i++) await work[i];
    return body;
  };
  return {
    saved,
    downloads,
    caches,
    install: async (): Promise<void> => {
      await dispatch('install', { method: 'GET', mode: '', url: '' });
    },
    open: (url, { mode = 'navigate', method = 'GET' } = {}) =>
      dispatch('fetch', { method, mode, url }),
  };
}

const makeSite = (version: string): Record<string, Answer> => ({
  [SITE]: { body: makePage(version) },
  [`${SITE}static/js/main.${version}.js`]: { body: `script ${version}` },
  [`${SITE}static/css/main.${version}.css`]: { body: `style ${version}` },
});

describe('service worker', () => {
  it('uses the newest page if the connection is fine', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    expect(await worker.open(SITE)).toBe(makePage('v2'));
  });

  it('uses the saved website if the connection is slow', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();

    // The files of the old version are gone from the server after a deploy
    Object.keys(site).forEach((url) => delete site[url]);
    Object.assign(site, makeSite('v2'));
    site[SITE] = { body: makePage('v2'), delay: 600 };
    expect(await worker.open(SITE)).toBe(makePage('v1'));
    const scriptUrl = `${SITE}static/js/main.v1.js`;
    expect(await worker.open(scriptUrl, { mode: 'no-cors' })).toBe('script v1');

    // The new version was saved in the meantime
    expect(await worker.open(SITE)).toBe(makePage('v2'));
  });

  it("doesn't open the old version again after an update", async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    // Slow enough for the saved page, which would ask for an update again
    site[SITE] = { body: makePage('v2'), delay: 400 };

    const { location } = window;
    Object.assign(window, { caches: worker.caches });
    const opened = new Promise((resolve) => {
      const reload = (): void => resolve(worker.open(SITE));
      Reflect.deleteProperty(window, 'location');
      Object.assign(window, { location: { pathname: '/', reload } });
    });
    await openNewVersion();
    expect(await opened).toBe(makePage('v2'));
    Object.assign(window, { location });
  });

  it.each<[string, Answer]>([
    ['there is no connection', 'offline'],
    ['the server has a problem', { body: 'Oops', status: 503 }],
  ])('uses the saved page if %s', async (_, answer) => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    site[SITE] = answer;
    expect(await worker.open(SITE)).toBe(makePage('v1'));
    expect(worker.saved.get(SITE)).toBe(makePage('v1'));
  });

  it('only saves a page once all of its files are saved', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    site[`${SITE}static/js/main.v2.js`] = 'offline';
    await worker.open(SITE);
    expect(worker.saved.get(SITE)).toBe(makePage('v1'));
  });

  it('never saves a missing file or its page', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    // For a moment, a deploy can have the page without all of its files
    const scriptUrl = `${SITE}static/js/main.v2.js`;
    delete site[scriptUrl];
    await worker.open(SITE);
    await worker.open(scriptUrl, { mode: 'no-cors' });
    expect(worker.saved.get(SITE)).toBe(makePage('v1'));

    // Otherwise the page would stay white, even after this
    site[scriptUrl] = { body: 'script v2' };
    expect(await worker.open(scriptUrl, { mode: 'no-cors' })).toBe('script v2');
  });

  it('never saves an error page, even if it looks like the website', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    site[SITE] = { body: makePage('v2'), status: 404 };
    await worker.open(SITE);
    expect(worker.saved.get(SITE)).toBe(makePage('v1'));
  });

  it('never saves a page that is not the website', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    site[SITE] = { body: 'Log in to use this wifi' };
    await worker.open(SITE);
    expect(worker.saved.get(SITE)).toBe(makePage('v1'));
  });

  it('downloads scripts and styles once', async () => {
    const worker = startServiceWorker(makeSite('v1'));
    await worker.install();
    worker.downloads.length = 0;
    const scriptUrl = `${SITE}static/js/main.v1.js`;
    expect(await worker.open(scriptUrl, { mode: 'no-cors' })).toBe('script v1');
    expect(worker.downloads).toEqual([]);
  });

  it('downloads a new version only once', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    const scriptUrl = `${SITE}static/js/main.v2.js`;
    site[scriptUrl] = { body: 'script v2', delay: 50 };
    worker.downloads.length = 0;

    // The page asks for its script while the new version is being saved
    const [page, script] = await Promise.all([
      worker.open(SITE),
      worker.open(scriptUrl, { mode: 'no-cors' }),
    ]);
    expect(page).toBe(makePage('v2'));
    expect(script).toBe('script v2');
    expect(worker.downloads.filter((url) => url === scriptUrl)).toHaveLength(1);
    expect(worker.saved.get(scriptUrl)).toBe('script v2');
  });

  it('keeps files that the page saved before it was installed', async () => {
    const worker = startServiceWorker(makeSite('v1'));
    const laterUrl = `${SITE}static/js/later.v1.chunk.js`;
    worker.saved.set(laterUrl, 'script that is not in the page');
    await worker.install();
    expect(worker.saved.has(laterUrl)).toBe(true);
  });

  it('keeps the last two versions', async () => {
    const site = makeSite('v1');
    const worker = startServiceWorker(site);
    await worker.install();
    Object.assign(site, makeSite('v2'));
    await worker.open(SITE);
    Object.assign(site, makeSite('v3'));
    await worker.open(SITE);
    expect(Array.from(worker.saved.keys()).sort()).toEqual([
      SITE,
      `${SITE}static/css/main.v2.css`,
      `${SITE}static/css/main.v3.css`,
      `${SITE}static/js/main.v2.js`,
      `${SITE}static/js/main.v3.js`,
    ]);
  });

  it('leaves everything else alone', async () => {
    const worker = startServiceWorker(makeSite('v1'));
    await worker.install();
    const cors = { mode: 'cors' };
    expect(await worker.open(`${SITE}202702.json`, cors)).toBeNull();
    expect(await worker.open(`${SITE}screenshot.png`)).toBeNull();
    expect(await worker.open('https://other.com/static/a.js', cors)).toBeNull();
    expect(await worker.open(SITE, { method: 'POST' })).toBeNull();
  });
});
