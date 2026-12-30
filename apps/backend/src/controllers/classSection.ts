import { HttpResponseInit } from "@azure/functions";
import axios from "axios";
// The slim build skips the parser we don't need, so it loads and parses faster
// eslint-disable-next-line import/no-unresolved -- the rule can't read package exports
import * as cheerio from "cheerio/slim";

const UIUC_BASE_URL = "https://courses.illinois.edu";

interface SectionData {
  crn: string;
  availability: string;
  status: string;
  restricted?: string;
}

/** Table holding one row per section on a course page */
const SECTION_TABLE_SELECTOR = "#schedule-course-table";

/** How long a course page is reused before it is downloaded again */
const CACHE_MS = 5 * 60 * 1000;

/** How long to wait for a course page before giving up */
const DOWNLOAD_TIMEOUT_MS = 10 * 1000;

/** Most course pages kept at once; the oldest is dropped first */
const MAX_CACHED_PAGES = 200;

/** The first three are used in the address of the course page */
const PARAMETER_FORMATS: Record<string, RegExp> = {
  term: /^\d{6}$/,
  subject: /^[A-Z]{2,5}$/i,
  courseNumber: /^\d{3}$/,
  crn: /^\d{5}$/,
};

interface CoursePage {
  fetchedAt: number;
  /** A promise, so that lookups arriving together share one download */
  sections: Promise<Map<string, SectionData>>;
}

/**
 * Course pages by URL. A page lists every section of its course, so one
 * download answers lookups for all of them.
 */
const pageCache = new Map<string, CoursePage>();

/**
 * Read the availability of every section, by CRN, out of the rendered section
 * table.
 *
 * Columns are resolved by header text rather than by position so that a column
 * being added or reordered upstream doesn't silently shift every field.
 */
function parseSections(html: string): Map<string, SectionData> {
  const sections = new Map<string, SectionData>();
  const $ = cheerio.load(html);
  const table = $(SECTION_TABLE_SELECTOR);

  const columns: Record<string, number> = {};
  table.find("thead th").each((index, th) => {
    const $th = $(th);
    let label = $th.text().replace(/\s+/g, " ").trim().toLowerCase();
    if (!label) {
      // Sortable columns are labelled like "CRN: Activate to sort"
      const aria = $th.attr("aria-label") || "";
      label = aria.split(":")[0].replace(/\s+/g, " ").trim().toLowerCase();
    }
    if (label && columns[label] === undefined) columns[label] = index;
  });

  const crnColumn = columns.crn;
  if (crnColumn === undefined) return sections;

  // Header rows have no `td`, so they are skipped for lack of a CRN
  table.find("tr").each((_index, row) => {
    const cells = $(row).find("td");
    const crn = $(cells[crnColumn]).text().trim();
    if (!crn || sections.has(crn)) return;

    // Read the nested definition list in the "Section Details" cell
    const details: Record<string, string> = {};
    const detailIndex = columns["section details"];
    if (detailIndex !== undefined) {
      let label = "";
      $(cells[detailIndex])
        .find("dl")
        .first()
        .children()
        .each((_i, el) => {
          const text = $(el).text().replace(/\s+/g, " ").trim();
          if (el.tagName === "dt") {
            label = text.replace(/:$/, "").toLowerCase();
          } else if (el.tagName === "dd" && label) {
            details[label] = text;
            label = "";
          }
        });
    }

    // Fall back to the status icon, labelled like "Section Open (Restricted)"
    const statusIndex = columns.status;
    const statusLabel =
      statusIndex === undefined
        ? ""
        : $(cells[statusIndex]).find("[aria-label]").attr("aria-label") || "";

    const restrictions = Object.keys(details)
      .filter((label) => label.indexOf("restriction") !== -1)
      .map((label) => details[label])
      .join("; ");

    sections.set(crn, {
      crn,
      availability:
        details.availability || statusLabel.replace(/^Section\s+/i, ""),
      status: "",
      restricted: restrictions,
    });
  });

  return sections;
}

async function fetchSections(url: string): Promise<Map<string, SectionData>> {
  const response = await axios.get(url, {
    // Lookups share a download, so one that never ends would block them all
    timeout: DOWNLOAD_TIMEOUT_MS,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      Accept: "text/html",
    },
  });

  // Sections are rendered server-side into #schedule-course-table.
  // (Course Explorer previously embedded them as a `var sectionDataObj = [...]`
  // JavaScript array; that variable no longer exists.)
  return parseSections(response.data);
}

/**
 * Get a course page, from the cache if it was downloaded recently
 */
function getCoursePage(url: string): CoursePage {
  const cached = pageCache.get(url);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached;

  const page = { fetchedAt: Date.now(), sections: fetchSections(url) };
  pageCache.delete(url); // so that it is added back as the newest
  pageCache.set(url, page);
  if (pageCache.size > MAX_CACHED_PAGES) {
    pageCache.delete(pageCache.keys().next().value as string);
  }

  // Don't reuse a failed download, or the page without sections that Course
  // Explorer serves when it is blocking requests
  const forget = () => {
    if (pageCache.get(url) === page) pageCache.delete(url);
  };
  page.sections.then((sections) => {
    if (sections.size === 0) forget();
  }, forget);

  return page;
}

/** An error answer, as `{ message }` */
const reply = (status: number, message: string): HttpResponseInit => ({
  status,
  jsonBody: { message },
});

/**
 * Proxy Controller to fetch real-time section availability from UIUC Course Explorer
 *
 * Query params:
 * - term: e.g., "202602" (YYYYMM format)
 * - subject: e.g., "CS"
 * - courseNumber: e.g., "124"
 * - crn: e.g., "12345"
 *
 * Returns:
 * {
 *   crn: string,
 *   availability: string,  // Raw text: "Open", "Closed", "Restricted", etc.
 *   status: "open" | "closed" | "restricted" | "unknown",  // Normalized status
 *   restrictions: string,
 *   lastUpdated: string
 * }
 *
 * NOTE: UIUC does NOT provide seat counts or enrollment numbers in sectionDataObj
 */
export const ClassSectionProxy = async (
  query: Record<string, string>
): Promise<HttpResponseInit> => {
  const invalid = Object.keys(PARAMETER_FORMATS).filter(
    (name) => !PARAMETER_FORMATS[name].test(query[name] ?? "")
  );
  if (invalid.length > 0) {
    return reply(
      400,
      `Missing or invalid query parameters: ${invalid.join(", ")}`
    );
  }
  const { term, subject, courseNumber, crn } = query;

  try {
    // Convert term format: 202602 -> 2026/spring
    const year = term.substring(0, 4);
    const monthCode = term.substring(4, 6);

    const semesterMap: Record<string, string> = {
      "01": "spring",
      "02": "spring",
      "05": "summer",
      "06": "summer",
      "08": "fall",
      "09": "fall",
      "12": "winter",
    };

    const semester = semesterMap[monthCode];

    if (!semester) {
      return reply(
        400,
        "Invalid term format. Expected: YYYYMM (e.g., 202602 for Spring 2026)"
      );
    }

    const url = `${UIUC_BASE_URL}/schedule/${year}/${semester}/${subject}/${courseNumber}`;

    const { fetchedAt, sections } = getCoursePage(url);
    const section = (await sections).get(crn);

    if (!section) {
      return reply(404, `Section with CRN ${crn} not found`);
    }

    const availability = section.availability || "Unknown";
    const restrictions = section.restricted || "";

    // Normalize to standard status
    let statusCategory: "open" | "closed" | "restricted" | "unknown" =
      "unknown";
    const availLower = availability.toLowerCase();
    if (availLower.includes("closed")) {
      statusCategory = "closed";
    } else if (
      availLower.includes("restricted") ||
      availLower.includes("reserved")
    ) {
      statusCategory = "restricted";
    } else if (availLower.includes("open")) {
      statusCategory = "open";
    }

    // Let browsers keep the answer until this copy of the page expires
    const maxAge = Math.ceil((fetchedAt + CACHE_MS - Date.now()) / 1000);
    return {
      status: 200,
      headers: {
        "Last-Modified": new Date(fetchedAt).toUTCString(),
        "Cache-Control": `max-age=${Math.max(0, maxAge)}`,
      },
      jsonBody: {
        crn: section.crn,
        availability,
        status: statusCategory,
        restrictions,
        lastUpdated: new Date(fetchedAt).toISOString(),
      },
    };
  } catch (err: any) {
    console.error("Error fetching section data:", err.message);
    return reply(502, `Failed to fetch section data: ${err.message}`);
  }
};
