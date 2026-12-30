// Checks who can read and change what in the database, with the real rules in
// `firestore.rules` and Google's own Firestore for local tests.
//
//   node --test infra/firebase-conf/firestore/rules.test.js
//
// It needs Java 11 or newer (set JAVA to use another one than the default),
// and downloads Firestore (64 MB) the first time.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const NAME = "cloud-firestore-emulator-v1.19.8.jar";
const SOURCE = `https://storage.googleapis.com/firebase-preview-drop/emulator/${NAME}`;
const SHA_256 =
  "9d43599ed6151199e8d604dc87fac51218e49e5f3a48519b1ae560bbe5e3382d";
const RULES = path.join(__dirname, "firestore.rules");

/** Gets the path of Firestore, after downloading it if it isn't there yet */
async function getFirestore() {
  const file = path.join(os.tmpdir(), NAME);
  const isRight = () =>
    fs.existsSync(file) &&
    createHash("sha256").update(fs.readFileSync(file)).digest("hex") ===
      SHA_256;
  if (!isRight()) {
    const response = await fetch(SOURCE);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    assert.ok(isRight(), `${SOURCE} is not the expected file`);
  }
  return file;
}

const getFreePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

let firestore;
let documents;
before(async () => {
  const jar = await getFirestore();
  const port = await getFreePort();
  firestore = spawn(
    process.env.JAVA || "java",
    ["-jar", jar, "--host", "127.0.0.1", "--port", port, "--rules", RULES],
    { stdio: "ignore" }
  );
  const address = `http://127.0.0.1:${port}`;
  documents = `${address}/v1/projects/demo/databases/(default)/documents`;
  for (let i = 0; i < 300; i += 1) {
    if (firestore.exitCode !== null) break;
    const isReady = await fetch(address).then(
      () => true,
      () => false
    );
    if (isReady) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Firestore didn't start. Is Java 11 or newer installed?");
});
after(() => firestore?.kill());

const encode = (part) =>
  Buffer.from(JSON.stringify(part)).toString("base64url");
/** Signs in as someone. "owner" can do everything, to prepare a test. */
const getHeaders = (person) => {
  if (person === null) return {};
  if (person === "owner") return { Authorization: "Bearer owner" };
  const claims = { sub: person, user_id: person, email: `${person}@x.edu` };
  // The local Firestore accepts tokens without a signature
  const token = `${encode({ alg: "none" })}.${encode(claims)}.`;
  return { Authorization: `Bearer ${token}` };
};

/** Tries something, and returns whether it was allowed */
async function can(person, method, document) {
  const response = await fetch(`${documents}/${document}`, {
    method,
    headers: getHeaders(person),
    body:
      method === "PATCH"
        ? JSON.stringify({ fields: { by: { stringValue: `${person}` } } })
        : undefined,
  });
  const text = await response.text();
  if (response.status === 403) return false;
  assert.equal(response.status, 200, text);
  return true;
}

const [READ, WRITE, DELETE] = ["GET", "PATCH", "DELETE"];

for (const collection of ["schedules", "friends"]) {
  test(`only you can use your own ${collection}`, async () => {
    await can("owner", WRITE, `${collection}/ann`);
    for (const method of [READ, WRITE, DELETE, WRITE]) {
      assert.equal(await can("ann", method, `${collection}/ann`), true, method);
    }
    for (const person of ["ben", null]) {
      for (const method of [READ, WRITE, DELETE]) {
        const isAllowed = await can(person, method, `${collection}/ann`);
        assert.equal(isAllowed, false, `${method} as ${person}`);
      }
    }
  });

  test(`nobody can list all ${collection}`, async () => {
    for (const person of ["ann", null]) {
      assert.equal(await can(person, READ, collection), false, `${person}`);
    }
  });
}

test("only the server can use everything else", async () => {
  for (const collection of [
    "friend-invites",
    "course_critique_course_data_cache",
    "something-new",
  ]) {
    await can("owner", WRITE, `${collection}/ann`);
    for (const person of ["ann", null]) {
      for (const method of [READ, WRITE, DELETE]) {
        const isAllowed = await can(person, method, `${collection}/ann`);
        assert.equal(isAllowed, false, `${method} ${collection} as ${person}`);
      }
    }
  }
});
