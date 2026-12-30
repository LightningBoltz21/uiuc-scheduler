// Runs against the compiled output: `npm test` builds it first.
const { test, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const { app } = require("@azure/functions");

// What the website can ask for, which is registered as the file loads
const register = mock.method(app, "http", () => {});
const { classSection } = require("../dist/classSection/index.js");

const [route] = register.mock.calls.map((call) => call.arguments);

const MINUTE = 60 * 1000;

const row = (crn, availability) => `
  <tr>
    <td>${crn}</td>
    <td><dl><dt>Availability:</dt><dd>${availability}</dd></dl></td>
  </tr>`;

const page = (...rows) => `
  <table id="schedule-course-table">
    <thead><tr><th>CRN</th><th>Section Details</th></tr></thead>
    <tbody>${rows.join("")}</tbody>
  </table>`;

const PAGE = page(
  row("11111", "Open"),
  row("22222", "Closed"),
  row("33333", "Open (Restricted)")
);

let download;
let course = 100;

const request = (parameters) =>
  classSection(
    {
      url: `https://example.com/api/classSection?${new URLSearchParams(
        parameters
      )}`,
    },
    { error: () => {} }
  );

const lookup = (crn, courseNumber = course) =>
  request({ term: "202702", subject: "CS", courseNumber, crn });

beforeEach(() => {
  mock.restoreAll();
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) });
  mock.method(console, "error", () => {});
  download = mock.method(axios, "get", async () => ({ data: PAGE }));
  // The cache outlives a test, so each one looks up its own course
  course += 1;
});

test("one download answers every section of a course", async () => {
  const statuses = [];
  for (const crn of ["11111", "22222", "33333"]) {
    statuses.push((await lookup(crn)).jsonBody.status);
  }
  assert.deepEqual(statuses, ["open", "closed", "restricted"]);
  assert.equal(download.mock.callCount(), 1);
});

test("a section only counts as open if the page says so", async () => {
  const html = page(row("11111", "Pending"), row("22222", ""));
  download.mock.mockImplementation(async () => ({ data: html }));
  const pending = (await lookup("11111")).jsonBody;
  assert.deepEqual(
    [pending.availability, pending.status],
    ["Pending", "unknown"]
  );
  const empty = (await lookup("22222")).jsonBody;
  assert.deepEqual([empty.availability, empty.status], ["Unknown", "unknown"]);
});

test("a table without <tbody> still works", async () => {
  const html = PAGE.replace(/<\/?tbody>/g, "");
  download.mock.mockImplementation(async () => ({ data: html }));
  assert.equal((await lookup("22222")).jsonBody.status, "closed");
});

test("lookups that arrive together share one download", async () => {
  const results = await Promise.all([lookup("11111"), lookup("22222")]);
  assert.deepEqual(
    results.map((result) => result.status),
    [200, 200]
  );
  assert.equal(download.mock.callCount(), 1);
});

test("a page is downloaded again after 5 minutes", async () => {
  await lookup("11111");
  download.mock.mockImplementation(async () => ({
    data: page(row("11111", "Closed")),
  }));

  mock.timers.tick(5 * MINUTE - 1);
  assert.equal((await lookup("11111")).jsonBody.status, "open");
  mock.timers.tick(1);
  assert.equal((await lookup("11111")).jsonBody.status, "closed");
  assert.equal(download.mock.callCount(), 2);
});

test("browsers may keep an answer only until the page expires", async () => {
  const first = await lookup("11111");
  assert.equal(first.headers["Cache-Control"], "max-age=300");

  mock.timers.tick(4 * MINUTE);
  const second = await lookup("22222");
  assert.equal(second.headers["Cache-Control"], "max-age=60");
  assert.equal(second.jsonBody.lastUpdated, first.jsonBody.lastUpdated);
});

test("courses are cached separately", async () => {
  await lookup("11111", "801");
  await lookup("11111", "802");
  assert.equal(download.mock.callCount(), 2);
});

test("a failed download is not reused", async () => {
  download.mock.mockImplementation(async () => {
    throw new Error("network down");
  });
  const failed = await lookup("11111");
  assert.equal(failed.status, 502);
  assert.equal(failed.headers?.["Cache-Control"], undefined);

  download.mock.mockImplementation(async () => ({ data: PAGE }));
  assert.equal((await lookup("11111")).status, 200);
});

test("a download that never ends is given up, and not reused", async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date", "setTimeout"] });
  // Like axios, this only gives up if it was given a timeout
  download.mock.mockImplementation(
    (_url, { timeout }) =>
      new Promise((_resolve, reject) => {
        if (timeout) setTimeout(() => reject(new Error("timeout")), timeout);
      })
  );
  const stuck = lookup("11111");
  mock.timers.tick(10 * 1000);
  const answer = await Promise.race([
    stuck,
    new Promise((resolve) => setImmediate(resolve, "still waiting")),
  ]);
  assert.equal(answer.status, 502);

  download.mock.mockImplementation(async () => ({ data: PAGE }));
  assert.equal((await lookup("11111")).status, 200);
});

test("a page without sections is not reused", async () => {
  download.mock.mockImplementation(async () => ({ data: page() }));
  assert.equal((await lookup("11111")).status, 404);

  download.mock.mockImplementation(async () => ({ data: PAGE }));
  assert.equal((await lookup("11111")).status, 200);
});

test("only the newest 200 courses are kept", async () => {
  await lookup("11111", "900");
  for (let i = 300; i < 500; i += 1) await lookup("11111", i);
  download.mock.resetCalls();

  await lookup("11111", "499");
  assert.equal(download.mock.callCount(), 0);
  await lookup("11111", "900");
  assert.equal(download.mock.callCount(), 1);
});

test("only looks up what could be a section", async () => {
  const valid = {
    term: "202702",
    subject: "CS",
    courseNumber: `${course}`,
    crn: "11111",
  };
  const invalid = {
    term: ["", "2027", "2027-2", "20270202"],
    subject: ["", "C", "C/S", "CS?", "..", "COMPSCI"],
    courseNumber: ["", "12", "1245", "124/", "12a", "../"],
    crn: ["", "1111", "111111", "abcde"],
  };
  for (const [name, values] of Object.entries(invalid)) {
    for (const value of values) {
      const answer = await request({ ...valid, [name]: value });
      assert.equal(answer.status, 400, `${name}: ${value}`);
      assert.match(answer.jsonBody.message, new RegExp(`: ${name}$`));
    }
  }
  const answer = await request({});
  assert.match(answer.jsonBody.message, /term, subject, courseNumber, crn$/);
  assert.equal(download.mock.callCount(), 0);

  assert.equal((await request(valid)).status, 200);
});

test("anyone can ask, at the address that the website uses", () => {
  assert.equal(route[0], "classSection");
  assert.equal(route[1].authLevel, "anonymous");
  assert.deepEqual(route[1].methods, ["GET"]);
});

test("asks Course Explorer for the right term and course", async () => {
  for (const term of ["202702", "202705", "202708", "202712"]) {
    await request({ term, subject: "CS", courseNumber: "225", crn: "11111" });
  }
  assert.deepEqual(
    download.mock.calls.map(({ arguments: [url] }) => url),
    ["spring", "summer", "fall", "winter"].map(
      (season) => `https://courses.illinois.edu/schedule/2027/${season}/CS/225`
    )
  );
});

// The columns of a real course page. Most of them only have a label.
const realRow = (crn, icon, ...details) => `
  <tr>
    <td aria-label="hide or show section details"></td>
    <td><i role="img" aria-label="Section ${icon}"><span>4</span></i></td>
    <td><a aria-label="Add this Section to a list."><i></i></a></td>
    <td><div>${crn}</div></td>
    <td><div>Lecture</div></td>
    <td><dl>${details
      .map(([name, text]) => `<dt>${name}</dt> <dd> ${text} </dd>`)
      .join("")}</dl></td>
  </tr>`;
const realPage = (...rows) => `
  <table id="schedule-course-table">
    <caption>CS 225 class schedule data for spring 2027</caption>
    <thead>
      <tr>
        <th aria-label="section details toggle control"></th>
        <th aria-label="Status: Activate to sort">Status</th>
        <th aria-label="Favorites: Activate to sort"><i></i></th>
        <th aria-label="CRN: Activate to sort"></th>
        <th aria-label="Type: Activate to sort">Type</th>
        <th aria-label="Section Details"></th>
      </tr>
    </thead>
    <tbody>${rows.join("")}</tbody>
  </table>`;

test("reads a real course page", async () => {
  const details = [
    ["Availability:", "CrossListOpen (Restricted)"],
    ["Part of Term:", "1"],
    ["Restriction(s):", "Restricted to Computer Science major(s)."],
  ];
  const html = realPage(
    realRow("31208", "CrossListOpen (Restricted)", ...details),
    realRow("35917", "Open", ["Availability:", "Open"]),
    realRow("31213", "Closed", ["Availability:", "CrossListOpen (Closed)"]),
    realRow("31224", "Open", ["Availability:", "Open (Reserved)"]),
    // Without details, there is still the icon
    realRow("31230", "Closed")
  );
  download.mock.mockImplementation(async () => ({ data: html }));
  const answers = [];
  for (const crn of ["31208", "35917", "31213", "31224", "31230"]) {
    const { status, jsonBody } = await lookup(crn);
    assert.equal(status, 200, crn);
    const { availability, restrictions } = jsonBody;
    answers.push([jsonBody.crn, jsonBody.status, availability, restrictions]);
  }
  assert.deepEqual(answers, [
    [
      "31208",
      "restricted",
      "CrossListOpen (Restricted)",
      "Restricted to Computer Science major(s).",
    ],
    ["35917", "open", "Open", ""],
    ["31213", "closed", "CrossListOpen (Closed)", ""],
    ["31224", "restricted", "Open (Reserved)", ""],
    ["31230", "closed", "Closed", ""],
  ]);
});
