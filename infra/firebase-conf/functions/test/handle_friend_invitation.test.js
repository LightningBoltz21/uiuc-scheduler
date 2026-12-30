// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const TERM = "202702";
const DAY = 24 * 60 * 60;

// In-memory stand-in for Firestore. Reads return copies, like the real one.
let docs;
let writes;
// Runs while the function looks up an account
let onGetUser;
const collection = (name) => ({
  doc: (id) => {
    const ref = {
      get: async () => {
        const data = structuredClone(docs[name][id]);
        const createdAt = data?.created;
        if (createdAt) data.created = { toDate: () => createdAt };
        return { ref, exists: data !== undefined, data: () => data };
      },
      set: async (data) => {
        writes.push(name);
        docs[name][id] = structuredClone(data);
      },
      delete: async () => {
        delete docs[name][id];
      },
    };
    return ref;
  },
});
const runTransaction = async (run) => {
  const sets = [];
  const result = await run({
    get: (ref) => ref.get(),
    set: (ref, data) => sets.push([ref, data]),
  });
  await Promise.all(sets.map(([ref, data]) => ref.set(data)));
  return result;
};

const firebasePath = require.resolve("../lib/src/firebase.js");
require.cache[firebasePath] = {
  id: firebasePath,
  filename: firebasePath,
  loaded: true,
  exports: {
    default: {
      auth: () => ({
        verifyIdToken: async (uid) => ({ uid }),
        getUser: async (uid) => {
          onGetUser();
          return { email: `${uid}@x.edu`, displayName: uid };
        },
      }),
      firestore: () => ({ collection, runTransaction }),
    },
  },
};
const {
  handleFriendInvitation,
} = require("../lib/src/handle_friend_invitation.js");

const accept = (inviteId, token) =>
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
        resolve({ status: this.statusCode, body });
      },
      send(body) {
        this.json(body);
      },
    };
    const data = JSON.stringify({ inviteId, token });
    Promise.resolve(
      handleFriendInvitation(
        { method: "POST", headers: {}, body: { data } },
        response
      )
    ).catch(reject);
  });

const version = (name) => ({ name, schedule: { pinnedCrns: [] }, friends: {} });
const senderVersions = () => docs.schedules.sender.terms[TERM].versions;
const invite = (versions, ageInDays) => ({
  sender: "sender",
  term: TERM,
  versions,
  created: new Date(Date.now() - ageInDays * DAY * 1000),
  link: true,
  validFor: 7 * DAY,
});

beforeEach(() => {
  writes = [];
  onGetUser = () => undefined;
  docs = {
    "friend-invites": { new: invite(["v1", "v2"], 1), old: invite(["v1"], 8) },
    friends: {},
    schedules: {
      sender: {
        version: 3,
        terms: { [TERM]: { versions: { v1: version("A"), v2: version("B") } } },
      },
    },
  };
});

test("gives the friend access", async () => {
  assert.deepEqual(await accept("new", "friend"), {
    status: 202,
    body: { email: "sender@x.edu", term: TERM },
  });
  assert.deepEqual(docs.friends.friend, {
    terms: { [TERM]: { accessibleSchedules: { sender: ["v1", "v2"] } } },
    info: { sender: { email: "sender@x.edu", name: "sender" } },
  });
  const friends = { friend: { email: "friend@x.edu", status: "Accepted" } };
  assert.deepEqual(senderVersions(), {
    v1: { ...version("A"), friends },
    v2: { ...version("B"), friends },
  });
});

test("keeps what the sender changes in the meantime", async () => {
  onGetUser = () => {
    senderVersions().v1.schedule.pinnedCrns = ["31208"];
  };
  await accept("new", "friend");
  assert.deepEqual(senderVersions().v1.schedule.pinnedCrns, ["31208"]);
  assert.equal(senderVersions().v1.friends.friend.status, "Accepted");
});

test("doesn't touch the sender's schedule if the link has expired", async () => {
  assert.deepEqual(await accept("old", "friend"), {
    status: 400,
    body: { message: "invite-expired" },
  });
  assert.deepEqual(writes, []);
  assert.equal("old" in docs["friend-invites"], false);
});

test("skips schedules that the sender has deleted", async () => {
  delete senderVersions().v1;
  assert.equal((await accept("new", "friend")).status, 202);
  assert.deepEqual(docs.friends.friend.terms[TERM].accessibleSchedules.sender, [
    "v2",
  ]);

  delete senderVersions().v2;
  const { body } = await accept("new", "other");
  assert.deepEqual(body, { message: "invalid-invite" });
});

test("says so if there is nothing to accept", async () => {
  await accept("new", "friend");
  writes = [];
  const messageFor = async (...args) => (await accept(...args)).body.message;
  assert.equal(await messageFor("new", "friend"), "already-accepted-all");
  assert.equal(await messageFor("new", "sender"), "accepting-self-schedule");
  assert.equal(await messageFor("missing", "friend"), "invalid-invite");
  assert.deepEqual(writes, []);
});
