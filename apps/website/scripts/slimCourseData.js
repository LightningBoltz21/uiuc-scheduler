// Plain Node script (no TypeScript), run by the deploy workflow
/* eslint-disable
     @typescript-eslint/no-var-requires,
     @typescript-eslint/no-unsafe-argument,
     @typescript-eslint/no-unsafe-assignment,
     @typescript-eslint/no-unsafe-call,
     @typescript-eslint/no-unsafe-member-access,
     @typescript-eslint/no-unsafe-return */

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
  addHashes(directory, hashes);
}

module.exports = { slimTermData, sampleTermData, slimDirectory };

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: slimCourseData.js <directory>');
  slimDirectory(directory);
}
