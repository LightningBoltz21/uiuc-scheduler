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
 * Usage: node scripts/slimCourseData.js <directory>
 */
const fs = require('fs');
const path = require('path');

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

function slimDirectory(directory) {
  fs.readdirSync(directory)
    // Term files are named by their term code, like `202702.json`
    .filter((file) => /^\d{6}\.json$/.test(file))
    .forEach((file) => {
      const filePath = path.join(directory, file);
      const before = fs.readFileSync(filePath, 'utf-8');
      const after = JSON.stringify(slimTermData(JSON.parse(before)));
      fs.writeFileSync(filePath, after, 'utf-8');

      const toKb = (text) => Math.round(Buffer.byteLength(text) / 1024);
      // eslint-disable-next-line no-console
      console.log(`${file}: ${toKb(before)} KB -> ${toKb(after)} KB`);
    });
}

module.exports = { slimTermData, slimDirectory };

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: slimCourseData.js <directory>');
  slimDirectory(directory);
}
