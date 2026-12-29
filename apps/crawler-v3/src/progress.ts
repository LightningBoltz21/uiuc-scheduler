/**
 * ProgressManager - Write-through cache system for crash recovery and resume capability
 * 
 * Directory structure:
 * /data/
 *   /{termCode}/
 *     /subjects/
 *       CS.json
 *       MATH.json
 *       ...
 *     progress.json
 *   {termCode}.json  (only created at end)
 *   indextemp.json   (renamed to index.json at the end of a run)
 *
 * A resume cache belongs to one scraping session, identified by
 * `progress.startedAt`. Subject files written before the session started are
 * ignored, so discarding a session (because it is stale or its data was
 * rejected) cannot be undone by leftover files. That matters in CI, where the
 * partial deploy pushes with `clean: false` and so never removes files from
 * gh-pages.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Course, TermData, Caches, Section, Meeting } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Resume caches older than this are discarded rather than resumed. A retry
 * chain normally finishes within hours; anything older belongs to a previous
 * weekly run and may reflect a Course Explorer state that no longer exists
 * (for example, a term that was listed before its sections were published).
 */
const MAX_PROGRESS_AGE_DAYS = (() => {
  const raw = process.env['MAX_PROGRESS_AGE_DAYS'];
  const parsed = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
})();

// ===== Type Definitions =====

export interface SubjectFile {
  subject: string;
  scrapedAt: number;
  courseCount: number;
  courses: Record<string, Course>;
  caches: Caches;  // Cache data for this subject's courses
}

export interface ProgressFile {
  termCode: string;
  termName: string;
  year: string;
  term: string;
  startedAt: number;
  lastUpdated: number;
  totalSubjects: number;
  coursesScraped: number;
  subjects: string[];  // Cached subject list to avoid re-scraping on resume
  completedSubjects: string[];
}

// ===== ProgressManager Class =====

export class ProgressManager {
  private outputDir: string;
  private termCode: string;
  private termName: string;
  private year: string;
  private term: string;
  private termDir: string;
  private subjectsDir: string;
  private progressFilePath: string;
  private progress: ProgressFile;

  constructor(
    outputDir: string,
    termCode: string,
    termName: string,
    year: string,
    term: string
  ) {
    this.outputDir = outputDir;
    this.termCode = termCode;
    this.termName = termName;
    this.year = year;
    this.term = term;
    
    // Use term code as directory name (e.g., "202602" for Spring 2026)
    this.termDir = path.join(outputDir, termCode);
    this.subjectsDir = path.join(this.termDir, 'subjects');
    this.progressFilePath = path.join(this.termDir, 'progress.json');
    
    // Initialize or load progress
    this.progress = this.loadOrCreateProgress();
  }

  // ===== Directory Management =====

  /**
   * Ensure all required directories exist
   */
  ensureDirectories(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
    if (!fs.existsSync(this.termDir)) {
      fs.mkdirSync(this.termDir, { recursive: true });
    }
    if (!fs.existsSync(this.subjectsDir)) {
      fs.mkdirSync(this.subjectsDir, { recursive: true });
    }
  }

  // ===== Progress File Management =====

  /**
   * Load existing progress or create new progress file
   */
  private loadOrCreateProgress(): ProgressFile {
    this.ensureDirectories();
    
    if (fs.existsSync(this.progressFilePath)) {
      try {
        const content = fs.readFileSync(this.progressFilePath, 'utf-8');
        const loaded = JSON.parse(content) as ProgressFile;
        
        const ageDays = (Date.now() - loaded.startedAt) / DAY_MS;
        if (ageDays > MAX_PROGRESS_AGE_DAYS) {
          console.log(
            `  ⚠️  Discarding progress.json started ${ageDays.toFixed(1)} days ago ` +
            `(older than MAX_PROGRESS_AGE_DAYS=${MAX_PROGRESS_AGE_DAYS}), starting fresh`
          );
          this.discardSubjectFiles();
          return this.createFreshProgress();
        }

        return loaded;
      } catch (error) {
        console.warn(`  ⚠️  Could not parse progress.json, starting fresh`);
      }
    }

    return this.createFreshProgress();
  }

  /**
   * Discard this term's resume cache and start a new session, persisting the
   * new progress.json so the reset survives a `clean: false` deploy.
   */
  reset(): void {
    this.discardSubjectFiles();
    this.progress = this.createFreshProgress();
    this.saveProgress();
  }

  private discardSubjectFiles(): void {
    if (fs.existsSync(this.subjectsDir)) {
      fs.rmSync(this.subjectsDir, { recursive: true, force: true });
    }
    this.ensureDirectories();
  }

  /**
   * Whether a subject file was written during the current session
   */
  private isFromCurrentSession(subjectFile: SubjectFile): boolean {
    return !(subjectFile.scrapedAt < this.progress.startedAt);
  }

  private createFreshProgress(): ProgressFile {
    const newProgress: ProgressFile = {
      termCode: this.termCode,
      termName: this.termName,
      year: this.year,
      term: this.term,
      startedAt: Date.now(),
      lastUpdated: Date.now(),
      totalSubjects: 0,
      coursesScraped: 0,
      subjects: [],
      completedSubjects: []
    };
    
    return newProgress;
  }

  /**
   * Save progress file to disk
   */
  saveProgress(): void {
    this.progress.lastUpdated = Date.now();
    const json = JSON.stringify(this.progress, null, 2);
    fs.writeFileSync(this.progressFilePath, json, 'utf-8');
  }

  /**
   * Record how many subjects this session will scrape
   */
  updateTotalSubjects(totalSubjects: number): void {
    this.progress.totalSubjects = totalSubjects;
    this.saveProgress();
  }

  /**
   * Cache subject list to avoid re-scraping on resume
   */
  cacheSubjects(subjects: string[]): void {
    this.progress.subjects = subjects;
    this.saveProgress();
  }

  /**
   * Get cached subject list (returns null if not cached)
   */
  getCachedSubjects(): string[] | null {
    return this.progress.subjects && this.progress.subjects.length > 0 ? this.progress.subjects : null;
  }

  // ===== Subject File Management =====

  /**
   * Get path for subject JSON file
   */
  getSubjectFilePath(subject: string): string {
    return path.join(this.subjectsDir, `${subject}.json`);
  }

  /**
   * Save subject file to disk
   */
  saveSubjectFile(subject: string, courses: Record<string, Course>, caches: Caches): void {
    const filePath = this.getSubjectFilePath(subject);
    const subjectFile: SubjectFile = {
      subject,
      scrapedAt: Date.now(),
      courseCount: Object.keys(courses).length,
      courses,
      caches
    };
    
    const json = JSON.stringify(subjectFile, null, 2);
    fs.writeFileSync(filePath, json, 'utf-8');
  }

  // ===== Subject Completion Tracking =====

  /**
   * Check if subject is fully completed
   */
  isSubjectCompleted(subject: string): boolean {
    return this.progress.completedSubjects.includes(subject);
  }

  /**
   * Mark subject as fully completed
   */
  markSubjectCompleted(subject: string, courseCount: number): void {
    this.progress.completedSubjects.push(subject);
    this.progress.coursesScraped += courseCount;
    this.saveProgress();
  }

  /**
   * Log resume status at startup
   */
  logResumeStatus(): void {
    const { completedSubjects, totalSubjects, coursesScraped } = this.progress;
    if (completedSubjects.length === 0) {
      console.log(`  ✓ No existing progress found, starting fresh`);
    } else {
      console.log(
        `  ✓ Resuming: ${completedSubjects.length}/${totalSubjects} subjects ` +
        `(${coursesScraped} courses) already scraped`
      );
    }
  }

  // ===== Final Merge =====

  /**
   * Merge all subject files into single courses map and merged caches
   */
  mergeAllSubjects(): { courses: Record<string, Course>; caches: Caches } {
    const allCourses: Record<string, Course> = {};
    const mergedCaches: Caches = {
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

    // Maps to track unique cache entries and their new indices
    const cacheMaps = {
      periods: new Map<string, number>(),
      dateRanges: new Map<string, number>(),
      scheduleTypes: new Map<string, number>(),
      campuses: new Map<string, number>(),
      attributes: new Map<string, number>(),
      restrictions: new Map<string, number>(),
      gradeBases: new Map<string, number>(),
      locations: new Map<string, number>(),
      finalDates: new Map<string, number>(),
      finalTimes: new Map<string, number>()
    };

    // Read all subject files from subjects directory
    if (!fs.existsSync(this.subjectsDir)) {
      return { courses: allCourses, caches: mergedCaches };
    }

    const files = fs.readdirSync(this.subjectsDir);

    for (const file of files) {
      if (!file.endsWith('.json')) continue;

      const filePath = path.join(this.subjectsDir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const subjectFile = JSON.parse(content) as SubjectFile;

        // Leftover from a discarded session (see the header comment)
        if (!this.isFromCurrentSession(subjectFile)) {
          console.log(`  ⏭️  Ignoring ${file} from a previous session`);
          continue;
        }

        // Build index remapping for this subject file
        const indexMaps = {
          periods: new Map<number, number>(),
          dateRanges: new Map<number, number>(),
          scheduleTypes: new Map<number, number>(),
          campuses: new Map<number, number>(),
          attributes: new Map<number, number>(),
          restrictions: new Map<number, number>(),
          gradeBases: new Map<number, number>(),
          locations: new Map<number, number>(),
          finalDates: new Map<number, number>(),
          finalTimes: new Map<number, number>()
        };

        // Merge caches and build index mappings
        if (subjectFile.caches) {
          // Periods (complex type, use JSON.stringify as key)
          subjectFile.caches.periods.forEach((item, oldIndex) => {
            const key = JSON.stringify(item);
            if (!cacheMaps.periods.has(key)) {
              const newIndex = mergedCaches.periods.length;
              cacheMaps.periods.set(key, newIndex);
              mergedCaches.periods.push(item);
              indexMaps.periods.set(oldIndex, newIndex);
            } else {
              indexMaps.periods.set(oldIndex, cacheMaps.periods.get(key)!);
            }
          });

          // Schedule types
          subjectFile.caches.scheduleTypes.forEach((item, oldIndex) => {
            if (!cacheMaps.scheduleTypes.has(item)) {
              const newIndex = mergedCaches.scheduleTypes.length;
              cacheMaps.scheduleTypes.set(item, newIndex);
              mergedCaches.scheduleTypes.push(item);
              indexMaps.scheduleTypes.set(oldIndex, newIndex);
            } else {
              indexMaps.scheduleTypes.set(oldIndex, cacheMaps.scheduleTypes.get(item)!);
            }
          });

          // Date ranges
          subjectFile.caches.dateRanges.forEach((item, oldIndex) => {
            if (!cacheMaps.dateRanges.has(item)) {
              const newIndex = mergedCaches.dateRanges.length;
              cacheMaps.dateRanges.set(item, newIndex);
              mergedCaches.dateRanges.push(item);
              indexMaps.dateRanges.set(oldIndex, newIndex);
            } else {
              indexMaps.dateRanges.set(oldIndex, cacheMaps.dateRanges.get(item)!);
            }
          });

          // Campuses
          subjectFile.caches.campuses.forEach((item, oldIndex) => {
            if (!cacheMaps.campuses.has(item)) {
              const newIndex = mergedCaches.campuses.length;
              cacheMaps.campuses.set(item, newIndex);
              mergedCaches.campuses.push(item);
              indexMaps.campuses.set(oldIndex, newIndex);
            } else {
              indexMaps.campuses.set(oldIndex, cacheMaps.campuses.get(item)!);
            }
          });

          // Attributes
          subjectFile.caches.attributes.forEach((item, oldIndex) => {
            if (!cacheMaps.attributes.has(item)) {
              const newIndex = mergedCaches.attributes.length;
              cacheMaps.attributes.set(item, newIndex);
              mergedCaches.attributes.push(item);
              indexMaps.attributes.set(oldIndex, newIndex);
            } else {
              indexMaps.attributes.set(oldIndex, cacheMaps.attributes.get(item)!);
            }
          });

          // Restrictions
          (subjectFile.caches.restrictions || []).forEach((item, oldIndex) => {
            if (!cacheMaps.restrictions.has(item)) {
              const newIndex = mergedCaches.restrictions.length;
              cacheMaps.restrictions.set(item, newIndex);
              mergedCaches.restrictions.push(item);
              indexMaps.restrictions.set(oldIndex, newIndex);
            } else {
              indexMaps.restrictions.set(oldIndex, cacheMaps.restrictions.get(item)!);
            }
          });

          // Grade bases
          subjectFile.caches.gradeBases.forEach((item, oldIndex) => {
            if (!cacheMaps.gradeBases.has(item)) {
              const newIndex = mergedCaches.gradeBases.length;
              cacheMaps.gradeBases.set(item, newIndex);
              mergedCaches.gradeBases.push(item);
              indexMaps.gradeBases.set(oldIndex, newIndex);
            } else {
              indexMaps.gradeBases.set(oldIndex, cacheMaps.gradeBases.get(item)!);
            }
          });

          // Locations (complex type, use JSON.stringify as key)
          subjectFile.caches.locations.forEach((item, oldIndex) => {
            const key = JSON.stringify(item);
            if (!cacheMaps.locations.has(key)) {
              const newIndex = mergedCaches.locations.length;
              cacheMaps.locations.set(key, newIndex);
              mergedCaches.locations.push(item);
              indexMaps.locations.set(oldIndex, newIndex);
            } else {
              indexMaps.locations.set(oldIndex, cacheMaps.locations.get(key)!);
            }
          });

          // Final dates
          subjectFile.caches.finalDates.forEach((item, oldIndex) => {
            if (!cacheMaps.finalDates.has(item)) {
              const newIndex = mergedCaches.finalDates.length;
              cacheMaps.finalDates.set(item, newIndex);
              mergedCaches.finalDates.push(item);
              indexMaps.finalDates.set(oldIndex, newIndex);
            } else {
              indexMaps.finalDates.set(oldIndex, cacheMaps.finalDates.get(item)!);
            }
          });

          // Final times
          subjectFile.caches.finalTimes.forEach((item, oldIndex) => {
            if (!cacheMaps.finalTimes.has(item)) {
              const newIndex = mergedCaches.finalTimes.length;
              cacheMaps.finalTimes.set(item, newIndex);
              mergedCaches.finalTimes.push(item);
              indexMaps.finalTimes.set(oldIndex, newIndex);
            } else {
              indexMaps.finalTimes.set(oldIndex, cacheMaps.finalTimes.get(item)!);
            }
          });
        }

        // Remap indices in course data
        for (const [courseId, course] of Object.entries(subjectFile.courses)) {
          // Course is a tuple: [title, sections, prereqs, description, coreqs]
          const [title, sections, prereqs, description, coreqs] = course;

          // Remap indices in each section
          const remappedSections: Record<string, Section> = {};
          for (const [sectionId, section] of Object.entries(sections)) {
            // Section is: [crn, meetings, credits, scheduleTypeIndex, campusIndex, attributeIndices, gradeBasisIndex]
            const [crn, meetings, credits, scheduleTypeIndex, campusIndex, attributeIndices, gradeBasisIndex] = section;

            // Remap meetings
            const remappedMeetings: Meeting[] = meetings.map(meeting => {
              // Meeting is: [periodIndex, days, room, locationIndex, instructors, dateRangeIndex, finalDateIndex, finalTimeIndex]
              const [periodIndex, days, room, locationIndex, instructors, dateRangeIndex, finalDateIndex, finalTimeIndex] = meeting;

              return [
                indexMaps.periods.get(periodIndex) ?? periodIndex,
                days,
                room,
                indexMaps.locations.get(locationIndex) ?? locationIndex,
                instructors,
                dateRangeIndex >= 0 ? (indexMaps.dateRanges.get(dateRangeIndex) ?? dateRangeIndex) : dateRangeIndex,
                finalDateIndex >= 0 ? (indexMaps.finalDates.get(finalDateIndex) ?? finalDateIndex) : finalDateIndex,
                finalTimeIndex >= 0 ? (indexMaps.finalTimes.get(finalTimeIndex) ?? finalTimeIndex) : finalTimeIndex
              ];
            });

            // Remap attribute indices
            const remappedAttributeIndices = attributeIndices.map(idx =>
              indexMaps.attributes.get(idx) ?? idx
            );

            // Create remapped section
            remappedSections[sectionId] = [
              crn,
              remappedMeetings,
              credits,
              indexMaps.scheduleTypes.get(scheduleTypeIndex) ?? scheduleTypeIndex,
              indexMaps.campuses.get(campusIndex) ?? campusIndex,
              remappedAttributeIndices,
              gradeBasisIndex >= 0 ? (indexMaps.gradeBases.get(gradeBasisIndex) ?? gradeBasisIndex) : gradeBasisIndex
            ];
          }

          // Add remapped course to allCourses
          allCourses[courseId] = [title, remappedSections, prereqs, description, coreqs];
        }
      } catch (error) {
        console.warn(`  ⚠️  Could not read ${file}, skipping`);
      }
    }

    return { courses: allCourses, caches: mergedCaches };
  }

  /**
   * Clean up temporary files after successful merge
   */
  cleanup(): void {
    try {
      // Delete subjects directory recursively
      if (fs.existsSync(this.subjectsDir)) {
        fs.rmSync(this.subjectsDir, { recursive: true, force: true });
      }
      
      // Delete progress file
      if (fs.existsSync(this.progressFilePath)) {
        fs.unlinkSync(this.progressFilePath);
      }
      
      // Delete term directory if empty
      if (fs.existsSync(this.termDir)) {
        const remaining = fs.readdirSync(this.termDir);
        if (remaining.length === 0) {
          fs.rmdirSync(this.termDir);
        }
      }
      
      console.log(`  ✓ Cleaned up temporary files`);
    } catch (error) {
      console.warn(`  ⚠️  Could not fully clean up temporary files:`, error);
    }
  }

}

// ===== Index File Management =====

/**
 * Write temporary index file (indextemp.json)
 */
export function writeIndexTemp(
  terms: Array<{ term: string; name: string }>,
  outputDir: string
): void {
  const indexData = { terms: mergeWithExistingTerms(terms, outputDir) };
  const tempPath = path.join(outputDir, 'indextemp.json');
  const json = JSON.stringify(indexData, null, 2);
  fs.writeFileSync(tempPath, json, 'utf-8');
}

/**
 * Merge the terms being scraped with terms already listed in index.json.
 *
 * The crawler only scrapes the most recent terms, but previously scraped terms
 * remain published alongside them. Writing only the current terms would drop
 * those older terms from the index and make them disappear from the website
 * even though their data files are still there, so any existing term whose
 * `<term>.json` is still present is preserved.
 */
function mergeWithExistingTerms(
  terms: Array<{ term: string; name: string }>,
  outputDir: string
): Array<{ term: string; name: string }> {
  const merged = new Map<string, string>();

  const indexPath = path.join(outputDir, 'index.json');
  if (fs.existsSync(indexPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as {
        terms?: Array<{ term: string; name: string }>;
      };
      for (const entry of existing.terms ?? []) {
        if (!entry?.term) continue;
        // Only keep terms whose data file is still published
        if (!fs.existsSync(path.join(outputDir, `${entry.term}.json`))) {
          console.log(`  ⚠️  Dropping ${entry.term} from index (no ${entry.term}.json)`);
          continue;
        }
        merged.set(entry.term, entry.name);
      }
    } catch (error) {
      console.warn(`  ⚠️  Could not read existing index.json, starting fresh:`, error);
    }
  }

  // Terms from this run take precedence (their names may have been corrected)
  for (const entry of terms) {
    merged.set(entry.term, entry.name);
  }

  // Sort newest first. Winter terms are coded with month 12 but fall before the
  // spring of the same coded year, so sort them as the previous year.
  const sortKey = (term: string): string =>
    term.slice(4, 6) === '12'
      ? `${parseInt(term.slice(0, 4), 10) - 1}12`
      : term;

  const result = [...merged.entries()]
    .map(([term, name]) => ({ term, name }))
    .sort((a, b) => sortKey(b.term).localeCompare(sortKey(a.term)));

  const retained = result.filter(t => !terms.some(n => n.term === t.term));
  if (retained.length > 0) {
    console.log(
      `  ✓ Preserving ${retained.length} previously published term(s): ` +
      retained.map(t => t.term).join(', ')
    );
  }

  return result;
}

/**
 * Promote indextemp.json to index.json (atomic rename)
 */
export function promoteIndexTemp(outputDir: string): boolean {
  const tempPath = path.join(outputDir, 'indextemp.json');
  const finalPath = path.join(outputDir, 'index.json');
  
  if (!fs.existsSync(tempPath)) {
    console.warn(`  ⚠️  indextemp.json not found, cannot promote`);
    return false;
  }
  
  try {
    // Use rename for atomic operation
    fs.renameSync(tempPath, finalPath);
    return true;
  } catch (error) {
    console.error(`  ❌ Failed to promote index.json:`, error);
    return false;
  }
}

/**
 * Check if indextemp.json exists
 */
export function hasIndexTemp(outputDir: string): boolean {
  return fs.existsSync(path.join(outputDir, 'indextemp.json'));
}

/**
 * Delete indextemp.json (on failure/abort)
 */
export function deleteIndexTemp(outputDir: string): void {
  const tempPath = path.join(outputDir, 'indextemp.json');
  if (fs.existsSync(tempPath)) {
    try {
      fs.unlinkSync(tempPath);
    } catch (error) {
      // Ignore errors
    }
  }
}
