import * as firebase from './firebase';

let mockIsOffline = true;
const mockDownload = jest.fn();

jest.mock('firebase/auth', () => ({}));
jest.mock('firebase/app', () => ({
  app: (): unknown => ({
    firestore: (): unknown => ({
      collection: (path: string): unknown => ({ path }),
    }),
  }),
  auth: {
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
