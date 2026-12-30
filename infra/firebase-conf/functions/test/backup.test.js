// Runs against the compiled output: `npm test` builds it first.
/* eslint-disable @typescript-eslint/no-var-requires */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Stand-in for Google's client, which copies collections to a storage bucket
let backups = [];
class FirestoreAdminClient {
  databasePath(project, database) {
    return `projects/${project}/databases/${database}`;
  }
  async exportDocuments(request) {
    backups.push(request);
    return [{ name: "operation" }];
  }
}
const clientPath = require.resolve("@google-cloud/firestore/build/src/v1");
require.cache[clientPath] = {
  id: clientPath,
  filename: clientPath,
  loaded: true,
  exports: { FirestoreAdminClient },
};
const { logger } = require("firebase-functions");
const { backupFirestore } = require("../lib/src/backup_firestore.js");

const PROJECT = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../../.firebaserc"), "utf8")
).projects.default;

const backUp = async (t) => {
  t.mock.method(logger, "info", () => {});
  process.env.GCLOUD_PROJECT = PROJECT;
  backups = [];
  await backupFirestore.run({}, {});
  assert.equal(backups.length, 1);
  return backups[0];
};

test("the backup has everything that people saved", async (t) => {
  const { name, collectionIds } = await backUp(t);
  assert.equal(name, `projects/${PROJECT}/databases/(default)`);
  // Without `friends`, nobody could see the schedules shared with them, and
  // without `friend-invites`, links that were already sent would stop working
  assert.deepEqual([...collectionIds].sort(), [
    "friend-invites",
    "friends",
    "schedules",
  ]);
});

test("every backup has a folder of its own in this project's bucket", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 11) });
  const first = await backUp(t);
  t.mock.timers.setTime(Date.UTC(2027, 0, 12));
  const second = await backUp(t);
  const bucket = `gs://${PROJECT}-firestore-backup/backups/`;
  assert.equal(first.outputUriPrefix, `${bucket}2027-01-11T00:00:00.000Z`);
  assert.equal(second.outputUriPrefix, `${bucket}2027-01-12T00:00:00.000Z`);
});
