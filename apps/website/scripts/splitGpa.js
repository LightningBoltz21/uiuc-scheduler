// Plain Node script (no TypeScript)
/* eslint-disable
     @typescript-eslint/no-var-requires,
     @typescript-eslint/no-unsafe-argument,
     @typescript-eslint/no-unsafe-assignment,
     @typescript-eslint/no-unsafe-member-access,
     @typescript-eslint/no-unsafe-return */

/**
 * Splits `public/gpa.json` into one file per subject (`public/gpa/CS.json`), so
 * that the website only downloads the subjects in the user's schedule.
 *
 * Run it after updating `public/gpa.json`: node scripts/splitGpa.js
 */
const fs = require('fs');
const path = require('path');

const PUBLIC_DIRECTORY = path.join(__dirname, '..', 'public');

/** Groups `{ "CS 225": [...] }` into `{ "CS": { "CS 225": [...] } }` */
function groupBySubject(gpaData) {
  const subjects = {};
  Object.entries(gpaData).forEach(([courseId, entries]) => {
    const [subject] = courseId.split(' ');
    subjects[subject] = { ...subjects[subject], [courseId]: entries };
  });
  return subjects;
}

module.exports = { groupBySubject };

if (require.main === module) {
  const gpaData = JSON.parse(
    fs.readFileSync(path.join(PUBLIC_DIRECTORY, 'gpa.json'), 'utf-8')
  );
  const subjects = Object.entries(groupBySubject(gpaData));

  const outputDirectory = path.join(PUBLIC_DIRECTORY, 'gpa');
  fs.rmSync(outputDirectory, { recursive: true, force: true });
  fs.mkdirSync(outputDirectory);
  subjects.forEach(([subject, courses]) => {
    fs.writeFileSync(
      path.join(outputDirectory, `${subject}.json`),
      JSON.stringify(courses)
    );
  });
  // eslint-disable-next-line no-console
  console.log(`Wrote ${subjects.length} files to ${outputDirectory}`);
}
