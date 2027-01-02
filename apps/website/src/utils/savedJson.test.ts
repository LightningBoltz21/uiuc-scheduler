import http from 'http';
import { AddressInfo } from 'net';

import { downloadJson, getSavedJson } from './savedJson';

// Downloads from a real server with the real axios. Every other test has a
// stand-in for it, which can't tell what the browser really sends and gets.

/** The file on the server. There is none if this is `null`. */
let file: { text: string; etag: string } | null = null;
const requests: string[] = [];
const server = http.createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Headers', 'If-None-Match');
  response.setHeader('Access-Control-Expose-Headers', 'ETag');
  if (request.method === 'OPTIONS') {
    response.end();
    return;
  }
  if (file === null) {
    response.writeHead(404).end('<h1>File not found</h1>');
    return;
  }
  response.setHeader('ETag', file.etag);
  const isNew = request.headers['if-none-match'] !== file.etag;
  response.writeHead(isNew ? 200 : 304).end(isNew ? file.text : undefined);
  requests.push(isNew ? 'sent' : 'nothing new');
});

/** The browser's saved copies, which the test environment doesn't have */
const copies = new Map<string, FakeResponse>();
class FakeResponse {
  headers: Map<string, string>;

  constructor(
    private text: string,
    { headers }: { headers?: Record<string, string> } = {}
  ) {
    this.headers = new Map(Object.entries(headers ?? {}));
  }

  json = (): Promise<unknown> => Promise.resolve(JSON.parse(this.text));
}

let url: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, 'localhost', resolve);
  });
  url = `http://localhost:${(server.address() as AddressInfo).port}/term.json`;
  const cache = {
    match: (key: string): Promise<FakeResponse | undefined> =>
      Promise.resolve(copies.get(key)),
    put: (key: string, copy: FakeResponse): Promise<unknown> =>
      Promise.resolve(copies.set(key, copy)),
  };
  Object.assign(window, {
    caches: { open: (): Promise<unknown> => Promise.resolve(cache) },
    Response: FakeResponse,
  });
});
afterAll(() => {
  server.close();
});

it('only downloads a file again if it changed', async () => {
  const [old, newer] = ['{"courses":1}', '{"courses":2}'];
  file = { text: old, etag: '"a"' };
  expect(await downloadJson(url, null)).toEqual({
    data: { courses: 1 },
    etag: '"a"',
  });

  // On the next visit
  const saved = await getSavedJson(url);
  expect(saved).toEqual({ data: { courses: 1 }, etag: '"a"' });
  expect(await downloadJson(url, '"a"')).toBeNull();

  file = { text: newer, etag: '"b"' };
  expect(await downloadJson(url, '"a"')).toEqual({
    data: { courses: 2 },
    etag: '"b"',
  });
  expect(requests).toEqual(['sent', 'nothing new', 'sent']);
  const copy = { data: { courses: 2 }, etag: '"b"' };
  expect(await getSavedJson(url)).toEqual(copy);

  // An error page isn't a file
  file = null;
  await expect(downloadJson(url, '"b"')).rejects.toThrow('404');
  expect(await getSavedJson(url)).toEqual(copy);
});

it('reuses an early download from index.html once and saves it', async () => {
  const before = requests.length;
  const earlyStore = window as Window & {
    earlyCourseData?: Record<string, Promise<Response | null>>;
  };
  const makeEarlyResponse = (body: string, etag: string, ok = true): Response =>
    ({
      ok,
      text: (): Promise<string> => Promise.resolve(body),
      headers: new Map([['ETag', etag]]),
    } as unknown as Response);

  earlyStore.earlyCourseData = {
    [url]: Promise.resolve(makeEarlyResponse('{"terms":1}', '"early"')),
  };
  expect(await downloadJson(url, null)).toEqual({
    data: { terms: 1 },
    etag: '"early"',
  });
  expect(requests).toHaveLength(before);
  expect(await getSavedJson(url)).toEqual({
    data: { terms: 1 },
    etag: '"early"',
  });

  // It is only used once, and skipped when we already have an ETag
  file = { text: '{"terms":2}', etag: '"server"' };
  earlyStore.earlyCourseData = {
    [url]: Promise.resolve(makeEarlyResponse('{"terms":99}', '"unused"')),
  };
  expect(await downloadJson(url, '"early"')).toEqual({
    data: { terms: 2 },
    etag: '"server"',
  });
  expect(requests).toHaveLength(before + 1);

  // If the early download failed, it falls back to a normal request
  earlyStore.earlyCourseData = { [url]: Promise.resolve(null) };
  expect(await downloadJson(url, null)).toEqual({
    data: { terms: 2 },
    etag: '"server"',
  });
  expect(requests).toHaveLength(before + 2);
  delete earlyStore.earlyCourseData;
});
