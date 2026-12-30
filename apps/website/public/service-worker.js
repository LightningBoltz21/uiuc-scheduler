/**
 * Keeps a copy of the website itself (the page, its scripts and its styles)
 * in the browser, so that opening it again doesn't depend on the connection.
 *
 *  - Files in `static/` have a hash of their content in their name,
 *    so a saved copy of them is never outdated.
 *  - The page still comes from the network if it answers quickly,
 *    so new versions of the website show up right away.
 *    The saved copy is only for connections that are slow or down.
 *
 * Everything else (course data, accounts, ...) works as if this didn't exist.
 *
 * Browsers keep using this file even if it's deleted from the website.
 * To turn it off, publish it with only these two lines instead:
 *   self.addEventListener('install', () => self.skipWaiting());
 *   self.addEventListener('activate', () => self.registration.unregister());
 * Also remove `registerServiceWorker()` from `src/index.tsx`.
 * Otherwise browsers keep the two lines above, which do nothing.
 */

// Also used in `registerServiceWorker.ts`
const CACHE_NAME = 'website';

// How long to wait for the network before using the saved page
const PATIENCE_MS = 300;

const PAGE_URL = self.registration.scope;
const STATIC_URL = new URL('static/', PAGE_URL).href;

// The files that are being downloaded right now, by URL. The page and
// `savePage` need the same ones, and Safari would download them twice.
const downloads = new Map();

/** Downloads a file in `static/` and saves it */
async function downloadStaticFile(url) {
  if (!downloads.has(url)) {
    const download = fetch(url).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        // It can still be used if there is no space left to save it
        await cache.put(url, response.clone()).catch(() => null);
      }
      return response;
    });
    downloads.set(url, download);
    const forget = () => downloads.delete(url);
    download.then(forget, forget);
  }
  const response = await downloads.get(url);
  return response.clone();
}

function findStaticFiles(html) {
  return Array.from(
    html.matchAll(/(?:src|href)="([^"]*static\/[^"]+)"/g),
    ([, path]) => new URL(path, PAGE_URL).href
  );
}

async function savePage(response) {
  const html = await response.text();
  const files = findStaticFiles(html);
  // This isn't our page, so don't save it
  if (files.length === 0) return;

  const cache = await caches.open(CACHE_NAME);
  const previousPage = await cache.match(PAGE_URL);
  const previousHtml = previousPage ? await previousPage.text() : '';
  if (html === previousHtml) return;

  // Save the files first, so that the saved page always has all of them
  await Promise.all(
    files.map(async (file) => {
      if (await cache.match(file)) return;
      await downloadStaticFile(file);
      if (!(await cache.match(file))) throw new Error(`could not save ${file}`);
    })
  );
  await cache.put(
    PAGE_URL,
    new Response(html, { headers: { 'Content-Type': 'text/html' } })
  );

  // There is no older version to clean up yet
  if (!previousPage) return;
  // Clean up older versions, except for the last one,
  // since a tab could still be loading it
  const urlsToKeep = [PAGE_URL, ...files, ...findStaticFiles(previousHtml)];
  const requests = await cache.keys();
  await Promise.all(
    requests
      .filter(({ url }) => !urlsToKeep.includes(url))
      .map((request) => cache.delete(request))
  );
}

async function getPage(event) {
  const download = fetch(event.request);
  event.waitUntil(
    download
      .then((response) => (response.ok ? savePage(response.clone()) : null))
      .catch(() => null)
  );

  const cache = await caches.open(CACHE_NAME);
  const savedPage = await cache.match(PAGE_URL);
  if (!savedPage) return download;

  const patience = new Promise((resolve) => {
    setTimeout(() => resolve(savedPage), PATIENCE_MS);
  });
  const page = download.then(
    (response) =>
      response.ok || response.type === 'opaqueredirect' ? response : savedPage,
    () => savedPage
  );
  return Promise.race([page, patience]);
}

async function getStaticFile(url) {
  const cache = await caches.open(CACHE_NAME);
  const savedFile = await cache.match(url);
  return savedFile || downloadStaticFile(url);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    fetch(PAGE_URL).then((response) => {
      if (!response.ok) throw new Error('could not download the page');
      return savePage(response);
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { method, mode, url } = event.request;
  if (method !== 'GET') return;
  if (mode === 'navigate') {
    const { origin, pathname } = new URL(url);
    if (origin + pathname === PAGE_URL) event.respondWith(getPage(event));
  } else if (url.startsWith(STATIC_URL)) {
    event.respondWith(getStaticFile(url));
  }
});
