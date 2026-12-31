import firebase from 'firebase/app';
import 'firebase/auth';

import { ErrorWithFields, softError } from '../log';
import { AnyScheduleData, FriendData } from './types';

// This data is not secret; it is included in the application bundle.
// Supply these environment variables when developing locally.
export const firebaseConfig = {
  apiKey: process.env['REACT_APP_FIREBASE_API_KEY'],
  authDomain: process.env['REACT_APP_FIREBASE_AUTH_DOMAIN'],
  projectId: process.env['REACT_APP_FIREBASE_PROJECT_ID'],
  storageBucket: process.env['REACT_APP_FIREBASE_STORAGE_BUCKET'],
  messagingSenderId: process.env['REACT_APP_FIREBASE_MESSAGING_SENDER_ID'],
  appId: process.env['REACT_APP_FIREBASE_APP_ID'],
  measurementId: process.env['REACT_APP_FIREBASE_MEASUREMENT_ID'],
};

const SCHEDULE_COLLECTION = 'schedules';
const FRIEND_COLLECTION = 'friends';

/**
 * Whether Firebase authentication is enabled in this environment.
 * To enable, supply the 5 Firebase config environment variables.
 */
export const isAuthEnabled =
  firebaseConfig.apiKey != null && firebaseConfig.apiKey !== '';

// These are set by `loadFirestore`, except for `auth`
/* eslint-disable import/no-mutable-exports */
let auth: firebase.auth.Auth = null as unknown as firebase.auth.Auth;
let db: firebase.firestore.Firestore =
  null as unknown as firebase.firestore.Firestore;
type SchedulesCollection =
  firebase.firestore.CollectionReference<AnyScheduleData>;
type FriendsCollection = firebase.firestore.CollectionReference<FriendData>;
let schedulesCollection: SchedulesCollection =
  null as unknown as SchedulesCollection;

let friendsCollection: FriendsCollection = null as unknown as FriendsCollection;

/* eslint-enable import/no-mutable-exports */
if (isAuthEnabled) {
  const app = firebase.initializeApp(firebaseConfig);

  auth = app.auth();

  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch((err) => {
    softError(
      new ErrorWithFields({
        message: 'error when configuring firebase auth persistence',
        source: err,
      })
    );
  });
}

export { auth, db, schedulesCollection, friendsCollection };

const USES_FIRESTORE_STORAGE_KEY = 'uses-firestore';

let firestoreLoad: Promise<void> | null = null;

/**
 * Downloads Firestore, which holds the data of signed-in accounts.
 * It's a fifth of the app's code, so it isn't part of the main download:
 * people who aren't signed in never need it.
 * `db` and the collections can only be used once this is done.
 */
export function loadFirestore(): Promise<void> {
  if (firestoreLoad === null) {
    firestoreLoad = import('firebase/firestore').then(
      () => {
        db = firebase.app().firestore();
        schedulesCollection = db.collection(
          SCHEDULE_COLLECTION
        ) as SchedulesCollection;
        friendsCollection = db.collection(
          FRIEND_COLLECTION
        ) as FriendsCollection;
        rememberFirestore();
      },
      (err) => {
        // Let the next call try again
        firestoreLoad = null;
        throw err;
      }
    );
  }
  return firestoreLoad;
}

// Remembers that this browser needs Firestore, so that next time it can be
// downloaded along with everything else. Signing out clears local storage.
function rememberFirestore(): void {
  try {
    localStorage.setItem(USES_FIRESTORE_STORAGE_KEY, 'true');
  } catch {
    // Local storage is full or blocked. Firestore still works without this.
  }
}

function neededFirestoreLastTime(): boolean {
  try {
    return localStorage.getItem(USES_FIRESTORE_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Opens the connection to Firestore's server while the account is still being
 * checked. Firestore only starts after that, and connecting takes a few round
 * trips, which can be seconds. Nothing can be edited until then.
 */
function connectToFirestore(): void {
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = 'https://firestore.googleapis.com';
  // Don't add `crossOrigin`. Firestore's requests allow cookies,
  // and browsers don't use the same connection for those that don't.
  document.head.append(link);
}

if (isAuthEnabled && neededFirestoreLastTime()) {
  connectToFirestore();
  // If this fails, `useLoadFirestore` tries again
  loadFirestore().catch(() => undefined);
}

export { firebase };

// Configure the enabled auth providers that firebase UI displays as options
export const authProviders = [
  firebase.auth.EmailAuthProvider.PROVIDER_ID,
  firebase.auth.GoogleAuthProvider.PROVIDER_ID,
];
