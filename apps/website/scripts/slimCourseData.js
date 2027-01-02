// Plain Node script (no TypeScript), run by the deploy workflow
/* eslint-disable
     @typescript-eslint/no-var-requires,
     @typescript-eslint/no-unsafe-argument,
     @typescript-eslint/no-unsafe-assignment,
     @typescript-eslint/no-unsafe-call,
     @typescript-eslint/no-unsafe-member-access,
     @typescript-eslint/no-unsafe-return,
     @typescript-eslint/restrict-template-expressions */

/**
 * Shrinks the crawled course data before it is published with the website.
 *
 * The crawler's output on the `gh-pages` branch is indented and includes every
 * course's description. The website never reads descriptions (`Course.ts` only
 * takes the title, sections and prerequisites), so every visitor would download
 * and parse them for nothing. The files on `gh-pages` are left as they are.
 *
 * To show descriptions on the website, stop dropping them in `slimTermData`.
 *
 * It also writes a small `<term>.sample.json` next to each term file, with only
 * the courses that a first-time visitor's schedule can start with. The website
 * shows those while the whole term is still downloading.
 *
 * And it adds a hash of each term's data to its file and to `index.json`, so
 * that the website can tell if the copy it saved is still the newest one.
 * ETags can't do that, because each deploy changes them.
 *
 * Usage: node scripts/slimCourseData.js <directory>
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const sampleCourseIds = require('../src/data/sampleCourseIds.json');

// Position of the first field in a crawled course that the website doesn't use:
// [title, sections, prerequisites, description, corequisites]
const FIRST_UNUSED_COURSE_FIELD = 3;

// Matches `SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY` in `src/data/sampleSchedule.ts`
const FIRST_VISIT_STORAGE_KEY = 'sample-schedule-v1';
const EARLY_SCRIPT_ID = 'early-course-data';
const EARLY_SCRIPT_TAG = new RegExp(
  `<script id="${EARLY_SCRIPT_ID}">[\\s\\S]*?<\\/script>`
);

/** Same newest-first order as `useDownloadTerms` (winter precedes spring) */
function getNewestTerm(terms) {
  const sortKey = (term) =>
    term.endsWith('12') ? `${Number(term.slice(0, 4)) - 1}12` : term;
  const newest = [...terms]
    .map((entry) => entry.term)
    .filter((term) => /^\d{6}$/.test(term))
    .sort((a, b) => sortKey(b).localeCompare(sortKey(a)))[0];
  return newest ?? null;
}

/**
 * Builds the small inline script that starts downloading `index.json` and the
 * newest term's sample courses while the main script is still downloading.
 * Returning visitors already have saved data and skip these requests.
 */
function buildEarlyFetchScript(newestTerm) {
  const files = newestTerm
    ? ['index.json', `${newestTerm}.sample.json`]
    : ['index.json'];
  const entries = files
    .map((file) => `${JSON.stringify(file)}:f(${JSON.stringify(file)})`)
    .join(',');
  return (
    `<script id="${EARLY_SCRIPT_ID}">` +
    '(function(){try{' +
    `if(location.hash.indexOf('#/invite/')===0||localStorage.getItem(${JSON.stringify(
      FIRST_VISIT_STORAGE_KEY
    )}))return;` +
    'var f=function(u){return fetch(u).catch(function(){return null})};' +
    `window.earlyCourseData={${entries}}` +
    '}catch(e){}})()' +
    '</script>'
  );
}

/** Adds the early-fetch script to `index.html`, if it is in the directory */
function addEarlyFetchToPage(directory, terms) {
  const htmlPath = path.join(directory, 'index.html');
  if (!fs.existsSync(htmlPath)) return;
  const newest = getNewestTerm(terms);
  const sampleExists =
    newest !== null &&
    fs.existsSync(path.join(directory, `${newest}.sample.json`));
  const script = buildEarlyFetchScript(sampleExists ? newest : null);
  const html = fs.readFileSync(htmlPath, 'utf-8');
  let nextHtml;
  if (EARLY_SCRIPT_TAG.test(html)) {
    nextHtml = html.replace(EARLY_SCRIPT_TAG, script);
  } else if (html.includes('</head>')) {
    nextHtml = html.replace('</head>', `${script}</head>`);
  } else {
    return;
  }
  fs.writeFileSync(htmlPath, nextHtml, 'utf-8');
}

function slimTermData(termData) {
  const courses = {};
  Object.entries(termData.courses).forEach(([courseId, course]) => {
    courses[courseId] = course.slice(0, FIRST_UNUSED_COURSE_FIELD);
  });
  return { ...termData, courses };
}

/** Keeps only the sample courses of a term */
function sampleTermData(termData) {
  const courses = {};
  sampleCourseIds.forEach((courseId) => {
    const course = termData.courses[courseId];
    if (course !== undefined) courses[courseId] = course;
  });
  return { ...termData, courses };
}

/** Adds the hash of each term's data to the list of terms */
function addHashes(directory, hashes) {
  const filePath = path.join(directory, 'index.json');
  const index = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const terms = index.terms.map((term) => ({
    ...term,
    hash: hashes[term.term],
  }));
  fs.writeFileSync(filePath, JSON.stringify({ ...index, terms }), 'utf-8');
  return terms;
}

function slimDirectory(directory) {
  const hashes = {};
  fs.readdirSync(directory)
    // Term files are named by their term code, like `202702.json`
    .filter((file) => /^\d{6}\.json$/.test(file))
    .forEach((file) => {
      const filePath = path.join(directory, file);
      const before = fs.readFileSync(filePath, 'utf-8');
      const termData = slimTermData(JSON.parse(before));
      const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify(termData))
        .digest('hex')
        .slice(0, 16);
      hashes[path.parse(file).name] = hash;
      const after = JSON.stringify({ ...termData, hash });
      fs.writeFileSync(filePath, after, 'utf-8');
      fs.writeFileSync(
        filePath.replace(/json$/, 'sample.json'),
        JSON.stringify(sampleTermData(termData)),
        'utf-8'
      );

      const toKb = (text) => Math.round(Buffer.byteLength(text) / 1024);
      // eslint-disable-next-line no-console
      console.log(`${file}: ${toKb(before)} KB -> ${toKb(after)} KB`);
    });
  const terms = addHashes(directory, hashes);
  addEarlyFetchToPage(directory, terms);
}

module.exports = {
  slimTermData,
  sampleTermData,
  slimDirectory,
  getNewestTerm,
  buildEarlyFetchScript,
};

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: slimCourseData.js <directory>');
  slimDirectory(directory);
}
