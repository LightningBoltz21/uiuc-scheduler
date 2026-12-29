/**
 * Tries to guess whether a term string is really a term or not.
 * Terms are of the form "202008", where the first 4 digits are a year
 * and the last 2 are a month.
 */
export function isTerm(maybeTerm: string): boolean {
  if (maybeTerm.length !== 6) return false;
  const [year, month] = [maybeTerm.substring(0, 4), maybeTerm.substring(4, 6)];
  const [yearAsNumber, monthAsNumber] = [Number(year), Number(month)];
  if (Number.isNaN(yearAsNumber) || yearAsNumber < 1970 || monthAsNumber > 2100)
    return false;
  if (Number.isNaN(monthAsNumber) || monthAsNumber < 0 || monthAsNumber > 12)
    return false;

  return true;
}

const COURSE_EXPLORER_SEASONS: Record<string, string> = {
  '02': 'spring',
  '05': 'summer',
  '08': 'fall',
  '12': 'winter',
};

/**
 * Gets the official page of a course (like "CS 225") in a term,
 * which lists all of its sections
 */
export function getCourseExplorerUrl(term: string, courseId: string): string {
  const [year, month] = [term.substring(0, 4), term.substring(4)];
  const season = COURSE_EXPLORER_SEASONS[month] ?? 'spring';
  const course = courseId.replace(' ', '/');
  return `https://courses.illinois.edu/schedule/${year}/${season}/${course}`;
}

/**
 * Gets the human-facing display name of a term/semester
 */
export function getSemesterName(term: string): string {
  if (!isTerm(term)) return 'Unknown';

  const year = term.substring(0, 4);
  const monthNum = Number.parseInt(term.substring(4), 10);
  const semester = ((): string => {
    switch (monthNum) {
      case 1:
        return 'Winter';
      case 2:
      case 3:
        return 'Spring';
      case 5:
      case 6:
        return 'Summer';
      case 8:
      case 9:
        return 'Fall';
      case 12:
        return 'Winter';
      default:
        return 'Unknown';
    }
  })();

  // Winter terms in Dec belong to next year (202612 = Winter 2026/2027)
  const displayYear =
    monthNum === 12 ? (parseInt(year, 10) + 1).toString() : year;
  return `${semester} ${displayYear}`;
}
