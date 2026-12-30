// Plays people who share schedules, with all the functions that the website calls.
// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { Timestamp } = require("@google-cloud/firestore");

const SPRING = "202702";
const FALL = "202608";
const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const SITE = "https://site.example/";

// In-memory stand-in for Firestore. Reads return copies, like the real one.
let docs;
let idCount;
const copy = (value) => {
  if (value instanceof Timestamp || typeof value !== "object") return value;
  if (value === null || Array.isArray(value)) return value && value.map(copy);
  const entries = Object.entries(value).map(([key, v]) => [key, copy(v)]);
  return Object.fromEntries(entries);
};
const doc = (name, id) => ({
  id,
  get: async () => read(name, id),
  set: async (data) => {
    docs[name][id] = copy(data);
  },
  update: async (changes) => {
    Object.assign(docs[name][id], copy(changes));
  },
  delete: async () => {
    delete docs[name][id];
  },
});
const read = (name, id) => ({
  id,
  ref: doc(name, id),
  exists: id in docs[name],
  data: () => copy(docs[name][id]),
});
const collection = (name, isMatch = () => true) => ({
  doc: (id = `new${(idCount += 1)}`) => doc(name, id),
  where: (field, operator, value) => {
    assert.equal(operator, "==");
    return collection(
      name,
      (data) =>
        isMatch(data) && JSON.stringify(data[field]) === JSON.stringify(value)
    );
  },
  get: async () => ({
    docs: Object.keys(docs[name])
      .filter((id) => isMatch(docs[name][id]))
      .map((id) => read(name, id)),
  }),
});
// Changes nothing until the end, like the real one
const batch = () => {
  const changes = [];
  return {
    get: (ref) => ref.get(),
    set: (ref, data) => changes.push(() => ref.set(data)),
    update: (ref, data) => changes.push(() => ref.update(data)),
    delete: (ref) => changes.push(() => ref.delete()),
    commit: () => Promise.all(changes.map((change) => change())),
  };
};
const firestore = () => ({
  collection: (name) => collection(name),
  batch,
  runTransaction: async (run) => {
    const transaction = batch();
    const result = await run(transaction);
    await transaction.commit();
    return result;
  },
});
firestore.Timestamp = Timestamp;

const getUser = async (uid) => ({
  uid,
  email: `${uid}@x.example`,
  displayName: uid.toUpperCase(),
});
const auth = () => ({
  verifyIdToken: async (token) => {
    if (!token.startsWith("token of ")) throw new Error("not a token");
    return getUser(token.slice("token of ".length));
  },
  getUser,
});

const firebasePath = require.resolve("../lib/src/firebase.js");
require.cache[firebasePath] = {
  id: firebasePath,
  filename: firebasePath,
  loaded: true,
  exports: { default: { auth, firestore } },
};
// What gets deployed. The website calls these functions by their names.
const functions = require("../lib/src/index.js");

const send = (name, data) =>
  new Promise((resolve, reject) => {
    const headers = {};
    const response = {
      statusCode: 200,
      setHeader: (header, value) => {
        headers[header.toLowerCase()] = value;
      },
      getHeader: (header) => headers[header.toLowerCase()],
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body, headers });
      },
      send(body) {
        this.json(body);
      },
    };
    const request = {
      method: "POST",
      headers: { origin: "https://site.example" },
      body: { data: JSON.stringify(data) },
    };
    Promise.resolve(functions[name](request, response)).catch(reject);
  });

// What people do on the website
const createLink = (person, versions, { term = SPRING, validFor = DAY } = {}) =>
  send("createFriendInvitationLink", {
    IDToken: `token of ${person}`,
    term,
    versions,
    redirectURL: SITE,
    validFor,
  });
const openLink = (person, link) => {
  const [address, inviteId] = link.split("#/invite/");
  assert.equal(address, SITE);
  return send("handleFriendInvitation", {
    inviteId,
    token: `token of ${person}`,
  });
};
const compare = (person, friends, term = SPRING) =>
  send("fetchFriendSchedules", {
    IDToken: `token of ${person}`,
    friends,
    term,
  });
const share = async (person, versions, friend, options) => {
  const { body } = await createLink(person, versions, options);
  const { status } = await openLink(friend, body.link);
  assert.equal(status, 202);
  return body.link;
};
const accessibleTo = (person, term = SPRING) =>
  docs.friends[person].terms[term].accessibleSchedules;

const version = (name, crn) => ({
  name,
  createdAt: "2026-12-01T00:00:00.000Z",
  schedule: { pinnedCrns: [crn] },
  friends: {},
});

beforeEach(() => {
  idCount = 0;
  docs = {
    "friend-invites": {},
    friends: {},
    schedules: {
      alex: {
        version: 3,
        terms: {
          [SPRING]: {
            versions: {
              main: version("Main", "31208"),
              backup: version("Backup", "31209"),
              secret: version("Secret", "31210"),
            },
          },
          [FALL]: { versions: { main: version("Last fall", "62711") } },
        },
      },
      kim: {
        version: 3,
        terms: { [SPRING]: { versions: { kims: version("Kim's", "40000") } } },
      },
    },
  };
});

test("a link shows friends the chosen schedules, and nothing else", async () => {
  await share("alex", ["main", "backup"], "sam");
  const { status, body } = await compare("sam", {
    alex: ["main", "backup", "secret"],
  });
  assert.equal(status, 200);
  assert.deepEqual(body, {
    alex: {
      versions: {
        main: { name: "Main", schedule: { pinnedCrns: ["31208"] } },
        backup: { name: "Backup", schedule: { pinnedCrns: ["31209"] } },
      },
    },
  });
});

test("a new friend or link doesn't replace the others", async () => {
  await share("alex", ["main"], "sam");
  await share("alex", ["main"], "kim");
  await share("alex", ["backup"], "sam");
  await share("kim", ["kims"], "sam");

  assert.deepEqual(docs.schedules.alex.terms[SPRING].versions.main.friends, {
    sam: { email: "sam@x.example", status: "Accepted" },
    kim: { email: "kim@x.example", status: "Accepted" },
  });
  assert.deepEqual(accessibleTo("sam"), {
    alex: ["main", "backup"],
    kim: ["kims"],
  });
  assert.deepEqual(accessibleTo("kim"), { alex: ["main"] });
});

test("each schedule has its own link", async () => {
  const main = (await createLink("alex", ["main"])).body.link;
  const backup = (await createLink("alex", ["backup"])).body.link;
  await openLink("sam", main);
  await openLink("kim", backup);
  assert.deepEqual(accessibleTo("sam"), { alex: ["main"] });
  assert.deepEqual(accessibleTo("kim"), { alex: ["backup"] });
});

test("each term has its own link", async () => {
  // Both schedules have the same ID, like copies from one term to another
  const spring = await share("alex", ["main"], "sam");
  const fall = await share("alex", ["main"], "sam", { term: FALL });
  assert.notEqual(spring, fall);

  const names = async (term) =>
    (await compare("sam", { alex: ["main"] }, term)).body.alex.versions.main
      .name;
  assert.equal(await names(SPRING), "Main");
  assert.equal(await names(FALL), "Last fall");
});

test("a link works for as long as its sender chose", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 11) });
  const hour = (await createLink("alex", ["main"], { validFor: HOUR })).body;
  const week = (await createLink("alex", ["main"], { validFor: 7 * DAY })).body;

  t.mock.timers.setTime(Date.now() + 1000 * (HOUR - 60));
  assert.equal((await openLink("sam", hour.link)).status, 202);
  t.mock.timers.setTime(Date.now() + 1000 * 120);
  assert.deepEqual((await openLink("kim", hour.link)).body, {
    message: "invite-expired",
  });
  t.mock.timers.setTime(Date.now() + 1000 * 6 * DAY);
  assert.equal((await openLink("kim", week.link)).status, 202);
});

test("only makes links to schedules that the sender has", async () => {
  for (const versions of [["kims"], ["main", "deleted"]]) {
    const { status, body } = await createLink("alex", versions);
    assert.equal(status, 400);
    assert.equal(body.link, undefined);
  }
  assert.deepEqual(docs["friend-invites"], {});
});

test("someone who was removed can't see the schedule, but others can", async () => {
  await share("alex", ["main"], "sam");
  await share("alex", ["main"], "kim");
  const { status } = await send("deleteSharedSchedule", {
    IDToken: "token of alex",
    peerUserId: "sam",
    term: SPRING,
    versions: ["main"],
    owner: true,
  });
  assert.equal(status, 200);

  const sams = await compare("sam", { alex: ["main"] });
  assert.deepEqual(Object.keys(sams.body), ["message"]);
  const kims = await compare("kim", { alex: ["main"] });
  assert.equal(kims.body.alex.versions.main.name, "Main");
});

test("doesn't show anything to people who aren't friends", async () => {
  await share("alex", ["main"], "sam");
  await share("kim", ["kims"], "lee");
  // Lee has a friend, but it isn't Alex
  for (const friends of [{ alex: ["main"] }, { alex: ["main"], kim: [] }]) {
    const { status, body } = await compare("lee", friends);
    assert.equal(status, 400);
    assert.deepEqual(Object.keys(body), ["message"]);
  }
});

test("doesn't do anything for people who aren't signed in", async () => {
  const link = await share("alex", ["main"], "sam");
  const before = copy(docs);
  // An account's ID isn't secret, unlike its token
  const requests = {
    createFriendInvitationLink: {
      IDToken: "alex",
      term: SPRING,
      versions: ["secret"],
      redirectURL: SITE,
      validFor: DAY,
    },
    handleFriendInvitation: { inviteId: link.split("/").pop(), token: "kim" },
    fetchFriendSchedules: {
      IDToken: "sam",
      friends: { alex: ["main"] },
      term: SPRING,
    },
    deleteSharedSchedule: {
      IDToken: "alex",
      peerUserId: "sam",
      term: SPRING,
      versions: ["main"],
      owner: true,
    },
  };
  for (const [name, request] of Object.entries(requests)) {
    const { status, body } = await send(name, request);
    assert.ok(status === 400 || status === 401, `${name}: ${status}`);
    assert.deepEqual(Object.keys(body), ["message"], name);
  }
  assert.deepEqual(docs, before);
});

test("lets the website read the answers", async () => {
  // The functions have another address than the website, so browsers only show
  // it an answer with this header
  const answers = [
    await createLink("alex", ["main"]),
    await openLink("sam", `${SITE}#/invite/missing`),
    await compare("sam", { alex: ["main"] }),
    await send("deleteSharedSchedule", {}),
  ];
  answers.forEach(({ headers }) => {
    const allowed = headers["access-control-allow-origin"];
    assert.ok(["*", "https://site.example"].includes(allowed), allowed);
  });
});
