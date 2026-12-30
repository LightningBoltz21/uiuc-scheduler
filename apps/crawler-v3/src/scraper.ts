import axios from 'axios';
import * as cheerio from 'cheerio';
import { ScrapedCourse, ScrapedSection, ScrapedMeeting } from './types';

/**
 * Course Explorer's XML API. With `mode=cascade`, one request returns every
 * course and section of a subject, so a term takes one request per subject
 * instead of one per course.
 */
const API_BASE_URL = 'https://courses.illinois.edu/cisapp/explorer/schedule';

const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Course Explorer answered normally but without the expected content. It does
 * this instead of returning a 403 once a runner has made too many requests.
 * Treat it like a 403 (stop, save progress, retry later) instead of saving
 * empty data.
 */
export class BlockedPageError extends Error {
  constructor(url: string, reason: string) {
    super(`Course Explorer returned an empty page for ${url} (${reason})`);
    this.name = 'BlockedPageError';
  }
}

async function fetchXml(url: string): Promise<cheerio.CheerioAPI> {
  const response = await axios.get<string>(url, {
    headers: {
      'User-Agent': 'uiuc-scheduler/crawler-v3 (educational project)',
      'Accept': 'application/xml'
    },
    responseType: 'text',
    timeout: REQUEST_TIMEOUT_MS
  });
  return cheerio.load(response.data, { xml: true });
}

/**
 * Fetches all subject codes for a given term
 * @param year - Year (e.g., "2026")
 * @param term - Term (e.g., "spring", "winter")
 * @returns Array of subject codes
 */
export async function scrapeSubjects(
  year: string,
  term: string
): Promise<string[]> {
  const url = `${API_BASE_URL}/${year}/${term}.xml`;
  console.log(`Fetching subjects from: ${url}`);

  const $ = await fetchXml(url);
  const subjects = $('subjects > subject')
    .map((_, el) => $(el).attr('id'))
    .get();

  // Course Explorer only lists terms that have subjects
  if (subjects.length === 0) {
    throw new BlockedPageError(url, 'no subjects listed');
  }
  return subjects;
}

/**
 * Fetches every course in a subject, with all of their sections
 * @param year - Year (e.g., "2026")
 * @param term - Term (e.g., "spring", "winter")
 * @param subject - Subject code (e.g., "CS", "MATH")
 */
export async function scrapeSubject(
  year: string,
  term: string,
  subject: string
): Promise<ScrapedCourse[]> {
  const url = `${API_BASE_URL}/${year}/${term}/${subject}.xml?mode=cascade`;
  const courses = parseSubject(await fetchXml(url));

  // A subject is only listed for a term if it has courses in it
  if (courses.length === 0) {
    throw new BlockedPageError(url, 'no courses listed');
  }
  // Every real course has a title, even with no sections this term
  const untitled = courses.find(course => !course.title);
  if (untitled) {
    throw new BlockedPageError(url, `no title for ${subject} ${untitled.number}`);
  }
  return courses;
}

/**
 * Reads the courses out of a subject's `mode=cascade` XML
 */
export function parseSubject($: cheerio.CheerioAPI): ScrapedCourse[] {
  const childText = (parent: any, name: string): string =>
    $(parent).children(name).text().replace(/\s+/g, ' ').trim();

  return $('cascadingCourse')
    .toArray()
    .map(courseEl => {
      // The ID is like "CS 225"
      const [subject = '', number = ''] = ($(courseEl).attr('id') ?? '').split(' ');

      return {
        subject,
        number,
        title: childText(courseEl, 'label'),
        description: childText(courseEl, 'description') || null,
        creditHours: parseCredits(childText(courseEl, 'creditHours')) ?? 3,
        sections: $(courseEl)
          .find('detailedSection')
          .toArray()
          .map(sectionEl => parseSection($, sectionEl, childText))
      };
    });
}

function parseSection(
  $: cheerio.CheerioAPI,
  sectionEl: any,
  childText: (parent: any, name: string) => string
): ScrapedSection {
  const crn = $(sectionEl).attr('id') ?? '';
  // A section with no meetings still gets one, with everything unassigned
  const found = $(sectionEl).find('meeting').toArray();
  const meetingEls = found.length > 0 ? found : [undefined];

  // Every meeting lists all of the section's instructors
  const instructors = [
    ...new Set(
      $(sectionEl)
        .find('instructor')
        .toArray()
        .map(el => $(el).text().replace(/\s+/g, ' ').trim())
        .filter(name => name && name !== 'TBA')
    )
  ];
  if (instructors.length === 0) instructors.push('Unassigned Instructor');

  const meetings = meetingEls.map((meetingEl): ScrapedMeeting => {
    const days = childText(meetingEl, 'daysOfTheWeek');
    const start = childText(meetingEl, 'start');
    const end = childText(meetingEl, 'end');
    const building = childText(meetingEl, 'buildingName');

    const isOnline = childText(meetingEl, 'type').toLowerCase().includes('online');
    // "Location Pending"/"n.a." mean the room is unassigned, not that the
    // section is online, so they map to TBA rather than ONLINE.
    const hasNoRoom = isPlaceholder(building);
    let room = `${childText(meetingEl, 'roomNumber')} ${building}`.trim();
    if (isOnline) {
      room = 'ONLINE';
    } else if (hasNoRoom) {
      room = 'TBA';
    }

    return {
      days: isPlaceholder(days) ? '' : days,
      ...parseTime(end ? `${start} - ${end}` : start),
      room,
      instructors,
      building: isOnline || hasNoRoom ? null : building,
      dateRange: parseMeetingDates(childText(meetingEl, 'meetingDateRange'))
    };
  });

  return {
    crn,
    // Sections without an ID (independent study, for example) fall back to
    // the CRN so that they don't all collide under the same empty key.
    sectionId: childText(sectionEl, 'sectionNumber') || crn,
    scheduleType: childText(meetingEls[0], 'type') || 'Lecture',
    creditHours: parseCredits(childText(sectionEl, 'creditHours')),
    attributes: [],
    title: childText(sectionEl, 'sectionTitle') || null,
    dateRange: parseDateRange(
      childText(sectionEl, 'startDate'),
      childText(sectionEl, 'endDate')
    ),
    meetings
  };
}

// ===== Helper Functions =====

/** Whether a day or building is one of the API's "not assigned" values */
function isPlaceholder(value: string): boolean {
  return ['', 'n.a.', 'n.a', 'tba', 'location pending'].includes(value.toLowerCase());
}

/** Reads credits like "3 hours.", or the most of "3 OR 4 hours." */
function parseCredits(text: string): number | null {
  const [, credits] = text.match(/(\d+(?:\.\d+)?)\s*hours?/i) ?? [];
  return credits ? parseFloat(credits) : null;
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

/**
 * Turns the API's dates, like "01-19-27Z", into the format the website reads.
 * Without them, the website estimates the dates from the term.
 */
function parseDateRange(startDate: string, endDate: string): string | null {
  const [start, end] = [startDate, endDate].map(date => {
    const [, month, day, year] = date.match(/^(\d{2})-(\d{2})-(\d{2})Z?$/) ?? [];
    const monthName = MONTHS[Number(month) - 1];
    return monthName && `${monthName} ${Number(day)}, 20${year}`;
  });
  return start && end ? `${start} - ${end}` : null;
}

/** Reads the dates of a single meeting, like "01/25/27-03/01/27" or "03/05/27" */
function parseMeetingDates(text: string): string | null {
  const [start = '', end = start] = text.replace(/\//g, '-').match(/\d+-\d+-\d+/g) ?? [];
  return parseDateRange(start, end);
}

function parseTimeToMinutes(timeStr: string): number {
  // Parse "03:00 PM" -> 900 minutes from midnight (15 * 60)
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return 0;
  
  let hours = parseInt(match[1]);
  const minutes = parseInt(match[2]);
  const period = match[3].toUpperCase();
  
  // Convert to 24-hour format
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  
  return hours * 60 + minutes;
}

function parseTime(timeText: string): { startTime: number; endTime: number } {
  // Check for ARRANGED times - use -1 as marker
  if (timeText === 'ARRANGED') {
    return { startTime: -1, endTime: -1 }; // -1 indicates ARRANGED
  }

  // Check for empty/unknown times - use -2 as marker for TBA
  if (timeText.trim() === '') {
    return { startTime: -2, endTime: -2 }; // -2 indicates TBA
  }

  // Match patterns like "8:00 AM - 8:50 AM" or "08:00-08:50" or "03:00PM - 03:50PM"
  const match = timeText.match(/(\d{1,2}:\d{2})\s*(AM|PM)?\s*-\s*(\d{1,2}:\d{2})\s*(AM|PM)?/i);

  if (match) {
    const start = match[1];
    const startPeriod = (match[2] || 'AM').toUpperCase();
    const end = match[3];
    const endPeriod = (match[4] || match[2] || 'PM').toUpperCase();

    const startTime = parseTimeToMinutes(`${start} ${startPeriod}`);
    const endTime = parseTimeToMinutes(`${end} ${endPeriod}`);

    return { startTime, endTime };
  }

  return { startTime: -2, endTime: -2 }; // -2 indicates TBA for unrecognized formats
}
