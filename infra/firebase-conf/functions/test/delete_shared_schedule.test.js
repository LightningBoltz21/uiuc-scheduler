// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const TERM = "202702";

// In-memory stand-in for Firestore. Reads return copies, like the real one.
let docs;
const collection = (name) => ({
  doc: (id) => ({ name, id }),
  // There are no invites here
  where: () => collection(name),
});
const runTransaction = (run) =>
  run({
    get: async ({ name, id }) =>
      id === undefined
        ? { docs: [] }
        : { data: () => structuredClone(docs[name][id]) },
    set: ({ name, id }, data) => {
      docs[name][id] = structuredClone(data);
    },
  });

const firebasePath = require.resolve("../lib/src/firebase.js");
require.cache[firebasePath] = {
  id: firebasePath,
  filename: firebasePath,
  loaded: true,
  exports: {
    default: {
      auth: () => ({ verifyIdToken: async (uid) => ({ uid }) }),
      firestore: () => ({ collection, runTransaction }),
    },
  },
};
const {
  deleteSharedSchedule,
} = require("../lib/src/delete_shared_schedule.js");

const remove = (request) =>
  new Promise((resolve, reject) => {
    const response = {
      setHeader: () => undefined,
      getHeader: () => undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body });
      },
    };
    const data = JSON.stringify({ term: TERM, ...request });
    Promise.resolve(
      deleteSharedSchedule(
        { method: "POST", headers: {}, body: { data } },
        response
      )
    ).catch(reject);
  });

const accepted = { status: "Accepted", email: "friend@x.edu" };
const friendsOf = (id) =>
  docs.schedules.sender.terms[TERM].versions[id].friends;
const accessible = () => docs.friends.friend.terms[TERM].accessibleSchedules;

beforeEach(() => {
  docs = {
    schedules: {
      sender: {
        terms: {
          [TERM]: {
            versions: {
              v1: { name: "A", friends: { friend: accepted, other: accepted } },
              v2: { name: "B", friends: { friend: accepted } },
            },
          },
        },
      },
    },
    friends: {
      friend: {
        terms: { [TERM]: { accessibleSchedules: { sender: ["v1", "v2"] } } },
        info: {},
      },
    },
  };
});

test("the owner stops sharing one schedule with a friend", async () => {
  const { status } = await remove({
    IDToken: "sender",
    peerUserId: "friend",
    versions: ["v1"],
    owner: true,
  });
  assert.equal(status, 200);
  assert.deepEqual(friendsOf("v1"), { other: accepted });
  assert.deepEqual(friendsOf("v2"), { friend: accepted });
  assert.deepEqual(accessible(), { sender: ["v2"] });
});

test("a friend removes everything that was shared with them", async () => {
  const { status } = await remove({
    IDToken: "friend",
    peerUserId: "sender",
    versions: ["v1", "v2"],
    owner: false,
  });
  assert.equal(status, 200);
  assert.deepEqual(friendsOf("v1"), { other: accepted });
  assert.deepEqual(friendsOf("v2"), {});
  assert.deepEqual(accessible(), {});
});

test("changes nothing if the request is incomplete", async () => {
  const before = structuredClone(docs);
  const { status } = await remove({ IDToken: "sender", owner: true });
  assert.equal(status, 400);
  assert.deepEqual(docs, before);
});
