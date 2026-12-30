import registerServiceWorker from './registerServiceWorker';

const register = jest.fn();
const saved: string[] = [];

describe('registerServiceWorker', () => {
  const { env } = process;
  beforeEach(() => {
    jest.useFakeTimers();
    saved.length = 0;
    process.env = { ...env, NODE_ENV: 'production', PUBLIC_URL: '.' };
    Object.assign(navigator, {
      serviceWorker: { controller: null, register },
    });
    const add = (url: string): void => {
      saved.push(url);
    };
    Object.assign(window, {
      caches: { open: () => Promise.resolve({ add }) },
    });
    // What the page has downloaded so far
    performance.getEntriesByType = (): PerformanceEntryList =>
      ['static/js/main.v1.js', 'static/css/main.v1.css', '202702.json'].map(
        (path) => ({ name: `http://localhost/${path}` } as PerformanceEntry)
      );
  });
  afterEach(() => {
    process.env = env;
    jest.useRealTimers();
  });

  /** Loads the page, and waits for longer than anything here takes */
  const loadPage = async (): Promise<void> => {
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    jest.advanceTimersByTime(60 * 1000);
    for (let i = 0; i < 10; i++) {
      // Each step has to wait for the one before it
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  };

  // First, because the page keeps listening after the other one
  it('is off while developing', async () => {
    process.env = { ...env, NODE_ENV: 'development' };
    await loadPage();
    expect(saved).toEqual([]);
    expect(register).not.toHaveBeenCalled();
  });

  it('saves the scripts and styles of a first visit', async () => {
    await loadPage();
    expect(saved).toEqual([
      'http://localhost/static/js/main.v1.js',
      'http://localhost/static/css/main.v1.css',
    ]);
    expect(register).toHaveBeenCalledWith('./service-worker.js');
  });
});
