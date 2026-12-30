import cloneDeep from 'lodash/cloneDeep';
import get from 'lodash/get';
import set from 'lodash/set';
import unset from 'lodash/unset';

// A small stand-in for `data/firebase` in tests, with a database in memory.
// Unlike a mock that only counts calls, it shows what ends up in the database.

type Doc = { data: () => unknown; metadata: { fromCache: boolean } };
type Ref = { path: string };
type User = { uid: string; providerData: [] };
/** Changes a list, or deletes it by returning nothing */
type Change = (list: string[]) => string[] | undefined;

/** The documents by address, like "schedules/uid-1" */
export const docs: Record<string, unknown> = {};
const listeners: Record<string, (doc: Doc) => void> = {};

// Far more than any test needs. Without a limit, a site that saves again and
// again would make the tests hang instead of fail.
const MAX_UPDATES = 200;
let updateCount = 0;

/** Tells the site about a document, like after another device changed it */
export function report(path: string): void {
  const data = cloneDeep(docs[path]);
  listeners[path]?.({ data: () => data, metadata: { fromCache: false } });
}

class FieldPath {
  names: string[];

  constructor(...names: string[]) {
    this.names = names;
  }
}

const FieldValue = {
  delete: (): Change => () => undefined,
  arrayUnion:
    (...items: string[]): Change =>
    (list) =>
      Array.from(new Set([...list, ...items])),
  arrayRemove:
    (...items: string[]): Change =>
    (list) =>
      list.filter((item) => !items.includes(item)),
};

const makeCollection = (name: string): unknown => ({
  doc: (id: string): unknown => {
    const path = `${name}/${id}`;
    return {
      path,
      onSnapshot: (
        _: unknown,
        listener: (typeof listeners)[string]
      ): (() => void) => {
        listeners[path] = listener;
        return (): void => {
          delete listeners[path];
        };
      },
      update: (...fieldsAndValues: unknown[]): Promise<void> => {
        updateCount += 1;
        if (updateCount > MAX_UPDATES) {
          throw new Error(`The site never stops saving ${path}`);
        }
        const doc = docs[path] as object | undefined;
        if (doc === undefined) return Promise.reject(new Error('no document'));
        for (let i = 0; i < fieldsAndValues.length; i += 2) {
          const { names } = fieldsAndValues[i] as FieldPath;
          let value = fieldsAndValues[i + 1];
          if (typeof value === 'function') {
            value = (value as Change)(get(doc, names) as string[]);
          }
          if (value === undefined) unset(doc, names);
          else set(doc, names, cloneDeep(value));
        }
        report(path);
        return Promise.resolve();
      },
    };
  },
});

let authListener: ((user: User | null) => void) | null = null;
/** Signs in as someone, or out */
export function reportUser(user: User | null): void {
  authListener?.(user);
}
const auth = {
  currentUser: { getIdToken: (): Promise<string> => Promise.resolve('token') },
  onAuthStateChanged: (listener: typeof authListener): (() => void) => {
    authListener = listener;
    return () => undefined;
  },
  signOut: (): Promise<void> => {
    reportUser(null);
    return Promise.resolve();
  },
};

/** What `data/firebase` exports, for `jest.mock` */
export const firebaseStandIn = {
  firebase: {
    auth: (): unknown => auth,
    firestore: { FieldPath, FieldValue },
  },
  firebaseConfig: {},
  isAuthEnabled: true,
  auth,
  loadFirestore: (): Promise<void> => Promise.resolve(),
  schedulesCollection: makeCollection('schedules'),
  friendsCollection: makeCollection('friends'),
  db: {
    runTransaction: (
      run: (transaction: unknown) => Promise<void>
    ): Promise<void> =>
      run({
        get: ({ path }: Ref) => Promise.resolve({ exists: path in docs }),
        set: ({ path }: Ref, value: unknown): void => {
          docs[path] = cloneDeep(value);
          report(path);
        },
      }),
  },
};
