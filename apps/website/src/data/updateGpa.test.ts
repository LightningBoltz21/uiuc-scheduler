import fs from 'fs';
import path from 'path';

// The script runs in plain Node, so it isn't TypeScript
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import * as script from '../../scripts/updateGpa';

type Row = Record<string, string>;
type Entry = { last: string; first: string; gpa: number; students: number };
type Courses = Record<string, Entry[]>;
const { parseCsv, summarizeGrades, toJson } = script as {
  parseCsv: (text: string) => Row[];
  summarizeGrades: (rows: Row[]) => Record<string, Courses>;
  toJson: (courses: Courses) => string;
};

const HEADER =
  'Year,Term,YearTerm,Subject,Number,Course Title,A+,A,A-,B+,B,B-,C+,C,C-,D+,D,D-,F,W,Primary Instructor';
const makeRow = (
  term: string,
  course: string,
  as: number,
  cs: number,
  instructor: string
): string =>
  `${term.slice(0, 4)},,${term},${course.replace(' ', ',')},"Data, ""Big""",` +
  `0,${as},0,0,0,0,0,${cs},0,0,0,0,0,5,"${instructor}"`;
const summarize = (...rows: string[]): Record<string, Courses> =>
  summarizeGrades(parseCsv([HEADER, ...rows].join('\r\n')));

describe('updateGpa', () => {
  it('adds up the grades of each instructor over all terms', () => {
    expect(
      summarize(
        makeRow('2017-fa', 'CS 225', 30, 0, 'Doe, Jane A'),
        makeRow('2024-sp', 'CS 225', 0, 10, 'Doe, Jane A'),
        makeRow('2024-sp', 'CS 225', 10, 10, 'Roe, Kim'),
        makeRow('2024-sp', 'MATH 241', 21, 0, 'Roe, Kim')
      )
    ).toEqual({
      CS: {
        'CS 225': [
          { last: 'Doe', first: 'Jane A', gpa: 3.5, students: 40 },
          { last: 'Roe', first: 'Kim', gpa: 3, students: 20 },
        ],
      },
      MATH: {
        'MATH 241': [{ last: 'Roe', first: 'Kim', gpa: 4, students: 21 }],
      },
    });
  });

  // The scale of the University of Illinois
  it.each([
    ['A+', 4],
    ['A', 4],
    ['A-', 3.67],
    ['B+', 3.33],
    ['B', 3],
    ['B-', 2.67],
    ['C+', 2.33],
    ['C', 2],
    ['C-', 1.67],
    ['D+', 1.33],
    ['D', 1],
    ['D-', 0.67],
    ['F', 0],
    ['W', undefined],
  ])('counts a grade of %s as %s', (letter, gpa) => {
    const [row = {}] = parseCsv(
      [HEADER, makeRow('2024-sp', 'CS 225', 0, 0, 'Doe, Jane')].join('\n')
    );
    // 7 students with this grade, and nobody with another one
    const [entry] =
      summarizeGrades([{ ...row, W: '0', [letter]: '7' }])['CS']?.['CS 225'] ??
      [];
    expect(entry?.gpa).toBe(gpa);
  });

  // Half of the terms were once left out because of this, without any error
  it('stops if a column is missing', () => {
    expect(() => parseCsv(HEADER.replace('Subject', 'Course Subject'))).toThrow(
      'no column Subject'
    );
  });

  it('skips a term that is a copy of an earlier one', () => {
    const { CS } = summarize(
      makeRow('2021-wi', 'CS 225', 30, 0, 'Doe, Jane'),
      makeRow('2020-su', 'CS 225', 30, 0, 'Doe, Jane'),
      makeRow('2021-su', 'CS 225', 25, 0, 'Doe, Jane')
    );
    expect(CS?.['CS 225']?.[0]?.students).toBe(55);
  });

  it('leaves out rows without grades or an instructor, and old terms', () => {
    expect(
      summarize(
        makeRow('2024-sp', 'CS 225', 0, 0, 'Doe, Jane'),
        makeRow('2024-sp', 'CS 225', 30, 0, ''),
        makeRow('2009-sp', 'CS 225', 30, 0, 'Doe, Jane')
      )
    ).toEqual({});
  });

  it('writes one line per course', () => {
    const { CS = {} } = summarize(
      makeRow('2024-sp', 'CS 233', 21, 0, 'Doe, Jane'),
      makeRow('2024-sp', 'CS 225', 21, 0, 'Doe, Jane')
    );
    const json = toJson(CS);
    expect(JSON.parse(json)).toEqual(CS);
    expect(json.split('\n')).toHaveLength(5);
  });
});

describe('public/gpa', () => {
  it('has the grades of all terms', () => {
    const directory = path.join(__dirname, '../../public/gpa');
    const students = fs.readdirSync(directory).flatMap((file) => {
      const courses = JSON.parse(
        fs.readFileSync(path.join(directory, file), 'utf-8')
      ) as Courses;
      return Object.values(courses).flatMap((entries) =>
        entries.map((entry) => entry.students)
      );
    });
    // With only half of the terms, there were 2.4 million
    expect(students.reduce((sum, count) => sum + count, 0)).toBeGreaterThan(
      5000000
    );
  });
});
