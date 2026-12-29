// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const USER = "user";
const TERM = "202702";

// In-memory stand-in for Firestore. Reads return copies, like the real one.
let docs;
let writes;
let replies;
let failReads;
const collection = (name) => ({
  doc: (id) => ({
    get: async () => {
      if (failReads === name) throw new Error("database is down");
      return { data: () => structuredClone(docs[name][id]) };
    },
    set: async (data) => {
      writes.push({ name, id, data: structuredClone(data) });
      docs[name][id] = structuredClone(data);
    },
  }),
});

const firebasePath = require.resolve("../lib/src/firebase.js");
require.cache[firebasePath] = {
  id: firebasePath,
  filename: firebasePath,
  loaded: true,
  exports: {
    default: {
      auth: () => ({ verifyIdToken: async () => ({ uid: USER }) }),
      firestore: () => ({ collection }),
    },
  },
};
const {
  fetchFriendSchedules,
} = require("../lib/src/fetch_friend_schedules.js");

const version = (name) => ({ name, schedule: { pinnedCrns: [] }, friends: {} });

const fetchSchedules = (friends) =>
  send(JSON.stringify({ IDToken: "token", friends, term: TERM }));

const send = (data) =>
  new Promise((resolve, reject) => {
    const response = {
      statusCode: 200,
      setHeader: () => undefined,
      getHeader: () => undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        replies += 1;
        // Wait for a moment, in case it replies again
        setTimeout(() => resolve({ status: this.statusCode, body }), 5);
      },
    };
    Promise.resolve(
      fetchFriendSchedules(
        { method: "POST", headers: {}, body: { data } },
        response
      )
    ).catch(reject);
  });

const accessible = () => docs.friends[USER].terms[TERM].accessibleSchedules;

beforeEach(() => {
  writes = [];
  replies = 0;
  failReads = undefined;
  docs = {
    friends: {
      [USER]: {
        terms: {
          [TERM]: { accessibleSchedules: { alex: ["v1", "v2"], sam: ["v1"] } },
        },
        info: {},
      },
    },
    schedules: {
      alex: {
        terms: { [TERM]: { versions: { v1: version("A"), v2: version("B") } } },
      },
      sam: { terms: { [TERM]: { versions: { v1: version("C") } } } },
    },
  };
});

test("returns the shared schedules without writing anything", async () => {
  const { status, body } = await fetchSchedules({ alex: ["v1"], sam: ["v1"] });
  assert.equal(status, 200);
  assert.deepEqual(body, {
    alex: { versions: { v1: { name: "A", schedule: { pinnedCrns: [] } } } },
    sam: { versions: { v1: { name: "C", schedule: { pinnedCrns: [] } } } },
  });
  assert.equal(writes.length, 0);
});

test("removes a version its owner deleted, once", async () => {
  delete docs.schedules.alex.terms[TERM].versions.v2;

  await fetchSchedules({ alex: ["v1", "v2"], sam: ["v1"] });
  assert.deepEqual(accessible(), { alex: ["v1"], sam: ["v1"] });
  assert.equal(writes.length, 1);

  await fetchSchedules({ alex: ["v1"], sam: ["v1"] });
  assert.equal(writes.length, 1);
});

test("removes a friend who no longer has any schedules", async () => {
  delete docs.schedules.sam;

  const { body } = await fetchSchedules({ alex: ["v1"], sam: ["v1"] });
  assert.deepEqual(body.sam, { versions: {} });
  assert.deepEqual(accessible(), { alex: ["v1", "v2"] });
  assert.equal(writes.length, 1);
});

test("replies once to a request it can't read", async () => {
  const { status, body } = await send("{not json");
  assert.equal(replies, 1);
  assert.equal(status, 401);
  assert.deepEqual(body, { message: "Bad request" });
});

test("replies once, and changes nothing, if the schedules can't be read", async (t) => {
  t.mock.method(console, "error", () => {});
  failReads = "schedules";
  const { status } = await fetchSchedules({ alex: ["v1"], sam: ["v1"] });
  assert.equal(replies, 1);
  assert.equal(status, 400);
  assert.equal(writes.length, 0);
});
