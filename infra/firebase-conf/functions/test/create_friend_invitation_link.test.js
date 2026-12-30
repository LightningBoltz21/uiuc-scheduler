// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const TERM = "202702";
const HOUR = 60 * 60;

const toTimestamp = (ms) => ({ toMillis: () => ms });

// In-memory stand-in for the invites and the sender's schedule
let invites;
let inviteCount;
const invitesCollection = {
  doc: () => ({ id: `invite${(inviteCount += 1)}` }),
  where: () => ({ ...invitesCollection }),
  get: async () => {
    const docs = Object.entries(invites).map(([id, invite]) => ({
      ref: { id },
      data: () => invite,
    }));
    return { docs, forEach: (run) => docs.forEach(run) };
  },
  add: async (invite) => {
    const ref = invitesCollection.doc();
    invites[ref.id] = invite;
    return ref;
  },
};
const schedule = { terms: { [TERM]: { versions: { v1: {}, v2: {} } } } };
const firestore = () => ({
  collection: (name) =>
    name === "friend-invites"
      ? invitesCollection
      : { doc: () => ({ get: async () => ({ data: () => schedule }) }) },
  batch: () => ({
    delete: ({ id }) => delete invites[id],
    set: ({ id }, invite) => (invites[id] = invite),
    commit: async () => undefined,
  }),
});
firestore.Timestamp = { fromDate: (date) => toTimestamp(date.getTime()) };

const firebasePath = require.resolve("../lib/src/firebase.js");
require.cache[firebasePath] = {
  id: firebasePath,
  filename: firebasePath,
  loaded: true,
  exports: {
    default: {
      auth: () => ({
        verifyIdToken: async (uid) => ({ uid, email: `${uid}@x.edu` }),
      }),
      firestore,
    },
  },
};
const {
  createFriendInvitationLink,
} = require("../lib/src/create_friend_invitation_link.js");

const createLink = () =>
  new Promise((resolve, reject) => {
    const response = {
      setHeader: () => undefined,
      getHeader: () => undefined,
      status: () => response,
      json: ({ link, message }) => resolve(link ?? message),
    };
    const data = JSON.stringify({
      IDToken: "sender",
      term: TERM,
      versions: ["v1"],
      redirectURL: "https://site",
      validFor: HOUR,
    });
    Promise.resolve(
      createFriendInvitationLink(
        { method: "POST", headers: {}, body: { data } },
        response
      )
    ).catch(reject);
  });

beforeEach(() => {
  invites = {};
  inviteCount = 0;
});

test("copying a link again keeps the one that was already sent", async () => {
  const link = await createLink();
  assert.equal(link, "https://site#/invite/invite1");
  invites.invite1.created = toTimestamp(Date.now() - 1000 * (HOUR - 60));

  assert.equal(await createLink(), link);
  assert.deepEqual(Object.keys(invites), ["invite1"]);
  // It's valid for the full time again
  assert.ok(Date.now() - invites.invite1.created.toMillis() < 10000);
});

test("never brings an expired link back", async () => {
  invites.old = { created: toTimestamp(Date.now() - 1000 * HOUR) };
  const link = await createLink();
  assert.equal(link.includes("old"), false);
  assert.equal("old" in invites, false);
  assert.equal(Object.keys(invites).length, 1);
});
