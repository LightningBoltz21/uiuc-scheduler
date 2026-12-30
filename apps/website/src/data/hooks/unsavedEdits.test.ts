import { act, renderHook } from '@testing-library/react';

import { SignedIn } from '../../contexts/account';
import useFirestoreDoc from './useFirestoreDoc';

jest.mock('../firebase', () => ({
  firebase: { firestore: { FieldPath: String, FieldValue: {} } },
  isAuthEnabled: true,
}));

type Data = { name: string };

/** Answers from the server, for each edit */
let answers: { save: () => void; refuse: () => void }[] = [];

const collection = {
  doc: (): unknown => ({
    onSnapshot: (_: unknown, listener: (doc: unknown) => void): unknown => {
      listener({ data: () => ({ name: '' }), metadata: { fromCache: false } });
      return () => undefined;
    },
    update: (): Promise<void> =>
      new Promise((resolve, reject) => {
        const refuse = (): void => reject(new Error('refused'));
        answers.push({ save: resolve, refuse });
      }),
  }),
} as unknown as Parameters<typeof useFirestoreDoc<Data>>[1];

function answer(edit: number, type: 'save' | 'refuse'): Promise<void> {
  return act(() => {
    answers[edit]?.[type]();
    return Promise.resolve();
  });
}

const account = { type: 'signedIn', id: 'user' } as SignedIn;

/** Whether the browser asks before it closes the page */
function asksBeforeClosing(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('closing the page', () => {
  let edit: (name: string) => void;
  let signOut: () => void;

  beforeEach(() => {
    answers = [];
    const { result, unmount } = renderHook(() =>
      useFirestoreDoc<Data>(account, collection, () => ({ name: '' }), 'test')
    );
    edit = (name): void => {
      const { current } = result;
      if (current.type !== 'loaded') throw new Error('not loaded');
      act(() => current.result.setData({ name }));
    };
    signOut = unmount;
  });

  it('asks first while the server is missing an edit', async () => {
    expect(asksBeforeClosing()).toBe(false);
    edit('Plan A');
    edit('Plan B');
    expect(asksBeforeClosing()).toBe(true);

    await answer(0, 'save');
    expect(asksBeforeClosing()).toBe(true);
    await answer(1, 'save');
    expect(asksBeforeClosing()).toBe(false);
  });

  it("doesn't ask about edits that the server refused", async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    edit('Plan A');
    await answer(0, 'refuse');
    expect(asksBeforeClosing()).toBe(false);
  });

  it("doesn't ask after signing out", () => {
    edit('Plan A');
    signOut();
    expect(asksBeforeClosing()).toBe(false);
  });
});
