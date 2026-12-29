import fs from 'fs';
import path from 'path';

// The analytics snippet is in the page itself, outside of the app's code
const html = fs.readFileSync(
  path.join(__dirname, '../public/index.html'),
  'utf-8'
);
const page = new DOMParser().parseFromString(html, 'text/html');

const addedScripts = (): string[] =>
  Array.from(document.head.querySelectorAll('script')).map(({ src }) => src);

const GOOGLE_SCRIPTS = [
  'https://www.googletagmanager.com/gtag/js?id=G-TPJQQ46MS9',
  'https://www.googletagmanager.com/gtm.js?id=GTM-PR8WRJSS',
];

describe('analytics in index.html', () => {
  let listeners: [string, EventListener][] = [];

  beforeEach(() => {
    jest.useFakeTimers();
    const addListener = jest.spyOn(window, 'addEventListener');
    document.head.innerHTML = '';
    Array.from(page.querySelectorAll('script')).forEach(({ textContent }) => {
      // eslint-disable-next-line no-eval
      window.eval(textContent ?? '');
    });
    listeners = addListener.mock.calls as [string, EventListener][];
  });
  afterEach(() => {
    // The window outlives a test
    listeners.forEach((args) => window.removeEventListener(...args));
    jest.useRealTimers();
  });

  it('has no scripts that download while the app is loading', () => {
    expect(page.querySelectorAll('script[src]')).toHaveLength(0);
    jest.advanceTimersByTime(14 * 1000);
    expect(addedScripts()).toEqual([]);
  });

  it('starts once when the app is shown', () => {
    window.dispatchEvent(new Event('app-shown'));
    expect(addedScripts()).toEqual(GOOGLE_SCRIPTS);

    // The app is shown again after switching terms
    window.dispatchEvent(new Event('app-shown'));
    jest.advanceTimersByTime(60 * 1000);
    expect(addedScripts()).toEqual(GOOGLE_SCRIPTS);
  });

  it('still starts if the app never loads', () => {
    jest.advanceTimersByTime(15 * 1000);
    expect(addedScripts()).toEqual(GOOGLE_SCRIPTS);
  });
});
