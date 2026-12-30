import * as fs from 'fs';
import * as path from 'path';
import {
  TermData,
  TermInfo,
  IndexData,
  Course,
  Section,
  Meeting,
  Caches,
  CacheLocation,
  ScrapedCourse,
  ScrapedMeeting
} from './types';
import { findBuildingLocation, logMissingLocations } from './locations';
import { getNameOfTermCode } from './utils';

// Files with fewer courses are from trying out the crawler (`MAX_SUBJECTS`).
// Even winter terms have more than 50.
const MIN_COURSES = 20;

/** Returns the position of a value in a list, adding it if it's new */
function indexIn(list: string[], value: string): number {
  const index = list.indexOf(value);
  return index === -1 ? list.push(value) - 1 : index;
}

/**
 * Converts minutes from midnight to a period like "1200 - 1250"
 */
function getPeriod(startTime: number, endTime: number): string {
  if (startTime === -1 || endTime === -1) return 'ARRANGED';
  if (startTime === -2 || endTime === -2) return 'TBA';

  // e.g., 720 minutes (12:00 PM) -> 1200
  const toHHMM = (minutes: number): string =>
    (Math.floor(minutes / 60) * 100 + (minutes % 60)).toString().padStart(4, '0');
  return `${toHHMM(startTime)} - ${toHHMM(endTime)}`;
}

/**
 * Returns the index of a building's coordinates, which are null if they're
 * unknown or if there is no building
 */
function getLocationIndex(locations: CacheLocation[], building: string | null): number {
  const { lat, long } =
    (building && findBuildingLocation(building)) || { lat: null, long: null };
  const index = locations.findIndex(loc => loc.lat === lat && loc.long === long);
  return index === -1 ? locations.push({ lat, long }) - 1 : index;
}

/**
 * Converts a scraped course to tuples, adding shared values to the caches
 */
function convertCourse(scraped: ScrapedCourse, caches: Caches): Course {
  const sections: Record<string, Section> = {};

  for (const section of scraped.sections) {
    // Some sections, mostly in Law, only meet on one day or for a few weeks
    const getDateRangeIndex = (meeting: ScrapedMeeting): number => {
      const dateRange = meeting.dateRange ?? section.dateRange;
      return dateRange ? indexIn(caches.dateRanges, dateRange) : -1;
    };

    sections[section.sectionId] = [
      section.crn,
      section.meetings.map((meeting): Meeting => [
        indexIn(caches.periods, getPeriod(meeting.startTime, meeting.endTime)),
        meeting.days,
        meeting.room,
        getLocationIndex(caches.locations, meeting.building),
        meeting.instructors,
        getDateRangeIndex(meeting),
        -1, // finalDateIndex (not implemented)
        -1  // finalTimeIndex (not implemented)
      ]),
      section.creditHours ?? scraped.creditHours,
      indexIn(caches.scheduleTypes, section.scheduleType),
      0,  // campusIndex (default)
      section.attributes.map(attribute => indexIn(caches.attributes, attribute)),
      -1  // gradeBasisIndex (not implemented)
    ];
    if (section.title) sections[section.sectionId][7] = section.title;
  }

  return [
    scraped.title,
    sections,
    [], // prerequisites (empty for MVP)
    scraped.description,
    []  // corequisites (empty for MVP)
  ];
}

/**
 * Converts all of a term's courses to the format the website reads
 */
export function buildTermData(scrapedCourses: ScrapedCourse[]): TermData {
  const courses: Record<string, Course> = {};
  const caches: Caches = {
    periods: [],
    dateRanges: [],
    scheduleTypes: [],
    campuses: [],
    attributes: [],
    restrictions: [],
    gradeBases: [],
    locations: [],
    finalDates: [],
    finalTimes: []
  };
  for (const course of scrapedCourses) {
    courses[`${course.subject} ${course.number}`] = convertCourse(course, caches);
  }
  return { courses, caches, updatedAt: new Date().toISOString(), version: 3 };
}

function writeJson(file: string, data: TermData | IndexData): void {
  const json = JSON.stringify(data, null, 2);
  fs.writeFileSync(file, json, 'utf-8');
  console.log(`✅ Written: ${file} (${(json.length / 1024).toFixed(2)} KB)`);
}

export function writeTermData(termData: TermData, termCode: string, outputDir: string): void {
  writeJson(path.join(outputDir, `${termCode}.json`), termData);

  // Log any buildings that need coordinates added
  logMissingLocations();
}

/** Counts the courses in a published term file, or none if it's damaged */
function countCourses(file: string): number {
  try {
    const { courses } = JSON.parse(fs.readFileSync(file, 'utf-8')) as TermData;
    return Object.keys(courses ?? {}).length;
  } catch {
    return 0;
  }
}

/**
 * Lists the terms in index.json, together with the terms already in it.
 *
 * The crawler only scrapes the most recent terms, but previously scraped terms
 * remain published alongside them. Writing only the current terms would drop
 * those older terms from the index and make them disappear from the website
 * even though their data files are still there, so any existing term whose
 * `<term>.json` is still present is preserved.
 *
 * Terms that are published but not in the index are added back. Until August
 * 2026, it only had the terms of the last crawl. That hid Spring 2026, and
 * people couldn't open the schedules they had made for it.
 */
export function writeIndex(terms: TermInfo[], outputDir: string): void {
  const indexPath = path.join(outputDir, 'index.json');
  const names = new Map<string, string>();

  if (fs.existsSync(indexPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as IndexData;
      for (const { term, name } of existing.terms) {
        if (fs.existsSync(path.join(outputDir, `${term}.json`))) {
          names.set(term, name);
        } else {
          console.log(`  ⚠️  Dropping ${term} from index (no ${term}.json)`);
        }
      }
    } catch (error) {
      console.warn(`  ⚠️  Could not read existing index.json, starting fresh:`, error);
    }
  }
  for (const file of fs.readdirSync(outputDir)) {
    const [, term] = file.match(/^(\d{6})\.json$/) ?? [];
    const name = term && !names.has(term) && getNameOfTermCode(term);
    if (name && countCourses(path.join(outputDir, file)) >= MIN_COURSES) {
      console.log(`  ➕ Adding ${name} back to the index`);
      names.set(term, name);
    }
  }
  // Terms from this run take precedence (their names may have been corrected)
  terms.forEach(({ term, name }) => names.set(term, name));

  // Sort newest first. Winter terms are coded with month 12 but fall before the
  // spring of the same coded year, so sort them as the previous year.
  const sortKey = ({ term }: TermInfo): string =>
    term.endsWith('12') ? `${Number(term.slice(0, 4)) - 1}12` : term;
  const allTerms = [...names]
    .map(([term, name]) => ({ term, name }))
    .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  writeJson(indexPath, { terms: allTerms });
}

/**
 * Thrown when a term's scraped data is refused for publication. Unlike a
 * network failure, retrying straight away will not help, so the caller should
 * discard the term's saved progress instead of resuming it.
 */
export class TermValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TermValidationError';
  }
}

/**
 * Sanity-check a term's data before it is written and published.
 *
 * A parsing regression upstream (Course Explorer changing its markup, for
 * example) produces courses with zero sections rather than an error, which
 * previously sailed through as a "successful" run and replaced good data on the
 * live site. Refuse to publish output that is obviously broken, and treat a
 * large drop against the previously published file for the same term as broken
 * too.
 */
export function validateTermData(
  termData: TermData,
  termCode: string,
  outputDir: string
): void {
  const courseCount = Object.keys(termData.courses).length;
  const sectionCount = Object.values(termData.courses).reduce(
    (total, course) => total + Object.keys(course[1]).length,
    0
  );

  if (courseCount === 0) {
    throw new TermValidationError(`${termCode}: scrape produced no courses at all`);
  }

  if (sectionCount === 0) {
    throw new TermValidationError(
      `${termCode}: scraped ${courseCount} courses but zero sections. ` +
      `This almost always means the section parser no longer matches ` +
      `Course Explorer's markup. Refusing to publish empty data.`
    );
  }

  if (termData.caches.periods.length === 0) {
    throw new TermValidationError(
      `${termCode}: no meeting times were parsed across ${sectionCount} ` +
      `sections. Refusing to publish.`
    );
  }

  // Subject listings only include courses offered that term, so nearly every
  // course has sections (4476 of 4484 in Fall 2026). Mostly empty courses
  // mean the pages weren't real course pages, as when Course Explorer served
  // "No Sections Available" for 4510 of 4527 Spring 2027 courses.
  const coursesWithSections = Object.values(termData.courses).filter(
    course => Object.keys(course[1]).length > 0
  ).length;
  if (coursesWithSections < courseCount * 0.5) {
    throw new TermValidationError(
      `${termCode}: only ${coursesWithSections} of ${courseCount} courses ` +
      `have any sections. Refusing to publish.`
    );
  }

  // Compare against the previously published file for this term, if present
  if (process.env['ALLOW_SECTION_DROP'] === '1') return;
  const existingPath = path.join(outputDir, `${termCode}.json`);
  if (!fs.existsSync(existingPath)) return;

  let previousSections = 0;
  try {
    const previous = JSON.parse(
      fs.readFileSync(existingPath, 'utf-8')
    ) as TermData;
    previousSections = Object.values(previous.courses ?? {}).reduce(
      (total, course) => total + Object.keys(course[1] ?? {}).length,
      0
    );
  } catch {
    // An unreadable existing file is not a reason to block a good scrape
    return;
  }

  if (previousSections > 0 && sectionCount < previousSections * 0.5) {
    throw new TermValidationError(
      `${termCode}: scraped ${sectionCount} sections, down from ` +
      `${previousSections} in the published data (a ` +
      `${Math.round((1 - sectionCount / previousSections) * 100)}% drop). ` +
      `Refusing to publish. Re-run to resume if this was a partial scrape, ` +
      `or set ALLOW_SECTION_DROP=1 if the decrease is real.`
    );
  }
}
