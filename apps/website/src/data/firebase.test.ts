import * as firebase from './firebase';

let mockIsOffline = true;
const mockDownload = jest.fn();

jest.mock('firebase/auth', () => ({}));
jest.mock('firebase/app', () => ({
  initializeApp: (): unknown => ({
    auth: (): unknown => ({
      setPersistence: (): Promise<void> => Promise.resolve(),
    }),
  }),
  app: (): unknown => ({
    firestore: (): unknown => ({
      collection: (path: string): unknown => ({ path }),
    }),
  }),
  auth: {
    Auth: { Persistence: { LOCAL: 'local' } },
    EmailAuthProvider: { PROVIDER_ID: 'password' },
    GoogleAuthProvider: { PROVIDER_ID: 'google.com' },
  },
}));
// Downloading Firestore is importing this
jest.mock('firebase/firestore', () => {
  mockDownload();
  if (mockIsOffline) throw new Error('Loading chunk 10 failed.');
  return {};
});

describe('loadFirestore', () => {
  it('can be tried again after a failed download, and runs once', async () => {
    window.localStorage.clear();
    // Nothing is downloaded until it's needed
    expect(mockDownload).toHaveBeenCalledTimes(0);

    await expect(firebase.loadFirestore()).rejects.toThrow('Loading chunk');
    expect(firebase.schedulesCollection).toBeNull();
    expect(window.localStorage).toHaveLength(0);

    mockIsOffline = false;
    await firebase.loadFirestore();
    await firebase.loadFirestore();
    expect(mockDownload).toHaveBeenCalledTimes(2);
    expect(firebase.schedulesCollection).toEqual({ path: 'schedules' });
    expect(firebase.friendsCollection).toEqual({ path: 'friends' });
    // Next time, it's downloaded along with everything else
    expect(window.localStorage).toHaveLength(1);
  });
});

describe('opening the website', () => {
  const API_KEY = 'REACT_APP_FIREBASE_API_KEY';
  const { [API_KEY]: apiKey } = process.env;
  afterAll(() => {
    if (apiKey === undefined) delete process.env[API_KEY];
    else process.env[API_KEY] = apiKey;
  });

  async function getEarlyConnections(): Promise<string[]> {
    document.head.innerHTML = '';
    jest.resetModules();
    await import('./firebase');
    return Array.from(document.head.children, (link) => link.outerHTML);
  }

  it('connects to Firestore early for people who were signed in', async () => {
    process.env[API_KEY] = 'fake';
    window.localStorage.clear();
    expect(await getEarlyConnections()).toEqual([]);

    window.localStorage.setItem('uses-firestore', 'true');
    // Firestore can't use the connection if this has a `crossorigin`
    expect(await getEarlyConnections()).toEqual([
      '<link rel="preconnect" href="https://firestore.googleapis.com">',
    ]);
  });
});
