// Plain Node script (no TypeScript)
/* eslint-disable
     @typescript-eslint/no-var-requires,
     @typescript-eslint/no-unsafe-argument,
     @typescript-eslint/no-unsafe-assignment,
     @typescript-eslint/no-unsafe-call,
     @typescript-eslint/no-unsafe-member-access,
     @typescript-eslint/no-unsafe-return,
     @typescript-eslint/restrict-template-expressions */

/**
 * Updates the grade data in `public/gpa`, which has one file per subject so
 * that the website only downloads the subjects in the user's schedule.
 *
 * The grades come from https://github.com/wadefagen/datasets/tree/main/gpa.
 * When new terms are added there, change `DATASET_COMMIT` to the newest commit
 * and run: node scripts/updateGpa.js
 */
const fs = require('fs');
const path = require('path');

const DATASET_COMMIT = '469f96862835d19d07721ba8df2d7c2ecd4f416c';
const DATASET_URL = `https://raw.githubusercontent.com/wadefagen/datasets/${DATASET_COMMIT}/gpa/uiuc-gpa-dataset.csv`;

// Older grades say little about a course today
const FIRST_YEAR = 2010;

const POINTS = {
  'A+': 4,
  A: 4,
  'A-': 3.67,
  'B+': 3.33,
  B: 3,
  'B-': 2.67,
  'C+': 2.33,
  C: 2,
  'C-': 1.67,
  'D+': 1.33,
  D: 1,
  'D-': 0.67,
  F: 0,
};
const COLUMNS = [
  'Year',
  'YearTerm',
  'Subject',
  'Number',
  'Primary Instructor',
  ...Object.keys(POINTS),
];

/** Reads CSV text into an object per row. No column may be missing. */
function parseCsv(text) {
  const [header, ...rows] = text
    .split(/\r?\n/)
    .filter((line) => line !== '')
    .map((line) =>
      // A field is either in quotes, or has no quotes or commas
      Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)).map(
        ([, quoted, plain]) => (quoted?.replace(/""/g, '"') ?? plain).trim()
      )
    );
  const missing = COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) {
    throw new Error(`The grade data has no column ${missing.join(', ')}`);
  }
  return rows.map((row) =>
    Object.fromEntries(header.map((column, i) => [column, row[i] ?? '']))
  );
}

const compare = (a, b) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/** Collects items in a map from each key to the items that have it */
function groupBy(items, getKey) {
  const groups = new Map();
  items.forEach((item) => {
    const key = getKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  return groups;
}

/**
 * Some terms were published as a copy of an earlier term by mistake.
 * This leaves those out, so that no grade counts twice.
 */
function removeRepeatedTerms(rows) {
  // Terms are like "2021-wi"
  const getOrder = (term) =>
    `${term.slice(0, 5)}${['wi', 'sp', 'su', 'fa'].indexOf(term.slice(5))}`;
  const terms = Array.from(groupBy(rows, (row) => row.YearTerm)).sort(
    ([termA], [termB]) => compare(getOrder(termA), getOrder(termB))
  );

  const seen = new Set();
  return terms.flatMap(([, termRows]) => {
    const content = termRows
      .map((row) =>
        JSON.stringify({ ...row, Year: '', Term: '', YearTerm: '' })
      )
      .sort()
      .join();
    if (seen.has(content)) return [];
    seen.add(content);
    return termRows;
  });
}

/** Adds up all grades in some rows */
function getGpa(rows) {
  let students = 0;
  let points = 0;
  rows.forEach((row) =>
    Object.entries(POINTS).forEach(([grade, value]) => {
      const count = Number(row[grade]);
      students += count;
      points += count * value;
    })
  );
  return { gpa: Number((points / students).toFixed(3)), students };
}

/**
 * Adds up the grades by course and instructor:
 * { CS: { "CS 225": [{ last, first, gpa, students }] } }
 */
function summarizeGrades(allRows) {
  const rows = removeRepeatedTerms(
    allRows.filter(({ Year }) => Number(Year) >= FIRST_YEAR)
  )
    .map((row) => ({
      ...row,
      courseId: `${row.Subject} ${row.Number}`,
      instructor: row['Primary Instructor'].replace(/,$/, ''),
    }))
    .filter((row) => row.instructor !== '' && getGpa([row]).students > 0)
    .sort(
      (a, b) =>
        compare(a.courseId, b.courseId) || compare(a.instructor, b.instructor)
    );

  const subjects = {};
  groupBy(rows, (row) => row.courseId).forEach((courseRows, courseId) => {
    const { Subject: subject } = courseRows[0];
    subjects[subject] = subjects[subject] ?? {};
    subjects[subject][courseId] = Array.from(
      groupBy(courseRows, (row) => row.instructor),
      ([instructor, instructorRows]) => {
        const [last, first = ''] = instructor.split(/,\s*/);
        return { last, first, ...getGpa(instructorRows) };
      }
    );
  });
  return subjects;
}

/** One line per course, so that changes are easy to read */
function toJson(courses) {
  const lines = Object.entries(courses).map(
    ([courseId, entries]) =>
      `${JSON.stringify(courseId)}:${JSON.stringify(entries)}`
  );
  return `{\n${lines.join(',\n')}\n}\n`;
}

module.exports = { parseCsv, summarizeGrades, toJson };

async function main() {
  const response = await fetch(DATASET_URL);
  if (!response.ok) throw new Error(`${DATASET_URL}: ${response.status}`);
  const text = new TextDecoder('latin1').decode(await response.arrayBuffer());
  const subjects = Object.entries(summarizeGrades(parseCsv(text)));

  const directory = path.join(__dirname, '..', 'public', 'gpa');
  fs.rmSync(directory, { recursive: true, force: true });
  fs.mkdirSync(directory);
  subjects.forEach(([subject, courses]) => {
    fs.writeFileSync(path.join(directory, `${subject}.json`), toJson(courses));
  });
  // eslint-disable-next-line no-console
  console.log(`Wrote ${subjects.length} files to ${directory}`);
}

if (require.main === module) {
  main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exitCode = 1;
  });
}
