import axios from 'axios';

import takeEarlyResponse from './earlyCourseData';

// The website shouldn't make anyone wait to hear that nothing has changed
// since their last visit. So it keeps its own copy of the files it downloads,
// shows that right away, and only then checks if there is a newer version.
//
// The browser's cache can't do this in every browser, and it often downloads
// files again that didn't change: GitHub Pages has several copies of each file
// with different ETags, and which one answers is random.
const CACHE_NAME = 'saved-json';

export type SavedJson<T> = {
  data: T;
  /** Identifies this version of the file, if the server supports that */
  etag: string | null;
};

/**
 * Gets the copy of a file from the last time that it was downloaded.
 * This doesn't use the network, so it's fast on any connection.
 * @returns `null` if there is no copy, or if the browser doesn't support it
 */
export async function getSavedJson<T>(
  url: string
): Promise<SavedJson<T> | null> {
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const response = await cache.match(url);
    if (response === undefined) return null;
    return {
      data: (await response.json()) as T,
      etag: response.headers.get('ETag'),
    };
  } catch {
    return null;
  }
}

async function saveJson(
  url: string,
  text: string,
  etag: string | null
): Promise<void> {
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const headers = etag === null ? undefined : { ETag: etag };
    await cache.put(url, new Response(text, { headers }));
  } catch {
    // It works without a copy as well, just not as fast
  }
}

/**
 * Downloads a file, and keeps a copy of it for the next time.
 * @param etag - the version that we already have, if any
 * @returns `null` if the version that we already have is the newest one
 */
export async function downloadJson<T>(
  url: string,
  etag: string | null
): Promise<SavedJson<T> | null> {
  if (etag === null) {
    const early = await takeEarlyResponse(url);
    if (early !== null) {
      try {
        const text = await early.text();
        const data = JSON.parse(text) as T;
        const newEtag = early.headers.get('ETag');
        // Don't wait for this, since the data can be used already
        saveJson(url, text, newEtag).catch(() => undefined);
        return { data, etag: newEtag };
      } catch {
        // Fall back to a normal download
      }
    }
  }

  const response = await axios.get<T>(url, {
    headers: etag === null ? {} : { 'If-None-Match': etag },
    validateStatus: (status) =>
      (status >= 200 && status < 300) || status === 304,
  });
  if (response.status === 304) return null;

  const headers = response.headers as Record<string, string> | undefined;
  const newEtag = headers?.['etag'] ?? null;
  const request = response.request as XMLHttpRequest | undefined;
  if (request !== undefined) {
    // Don't wait for this, since the data can be used already
    saveJson(url, request.responseText, newEtag).catch(() => undefined);
  }
  return { data: response.data, etag: newEtag };
}
