/**
 * Saves each subject as soon as it is scraped, so that a run that gets blocked
 * can resume:
 *
 *   data/<term>/progress.json           when this crawl started, and its subjects
 *   data/<term>/subjects/<subject>.json the courses of each finished subject
 *
 * Subject files from before the crawl started are ignored. The workflow's
 * partial deploy never removes files from gh-pages, so the files of a crawl
 * that was given up can come back.
 */

import * as fs from 'fs';
import * as path from 'path';
import { ScrapedCourse } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Older progress is discarded rather than resumed. A retry chain normally
 * finishes within hours; anything older belongs to a previous weekly run and
 * may reflect a Course Explorer state that no longer exists (for example, a
 * term that was listed before its sections were published).
 */
const MAX_PROGRESS_AGE_DAYS = Number(process.env['MAX_PROGRESS_AGE_DAYS']) || 5;

/** Reads a JSON file, or returns null if it is missing or damaged */
function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

export class CrawlProgress {
  private startedAt = Date.now();
  private subjects: string[] = [];
  private readonly progressFile: string;
  private readonly subjectsDir: string;

  constructor(private readonly termDir: string) {
    this.progressFile = path.join(termDir, 'progress.json');
    this.subjectsDir = path.join(termDir, 'subjects');

    const saved = readJson(this.progressFile);
    if (Date.now() - saved?.startedAt <= MAX_PROGRESS_AGE_DAYS * DAY_MS) {
      this.startedAt = saved.startedAt;
      this.subjects = saved.subjects;
    } else if (saved) {
      console.log(`  ⚠️  Ignoring progress older than ${MAX_PROGRESS_AGE_DAYS} days`);
    }
  }

  /** The term's subjects, or an empty list if they weren't scraped yet */
  getSubjects(): string[] {
    return this.subjects;
  }

  saveSubjects(subjects: string[]): void {
    this.subjects = subjects;
    fs.mkdirSync(this.subjectsDir, { recursive: true });
    fs.writeFileSync(
      this.progressFile,
      JSON.stringify({ startedAt: this.startedAt, subjects })
    );
  }

  /** The courses of a subject, or null if this crawl still has to scrape it */
  getCourses(subject: string): ScrapedCourse[] | null {
    const saved = readJson(this.getSubjectFile(subject));
    return saved?.scrapedAt >= this.startedAt && Array.isArray(saved.courses)
      ? saved.courses
      : null;
  }

  saveCourses(subject: string, courses: ScrapedCourse[]): void {
    fs.writeFileSync(
      this.getSubjectFile(subject),
      JSON.stringify({ scrapedAt: Date.now(), courses })
    );
  }

  /** Makes the next run scrape everything again */
  restart(): void {
    this.startedAt = Date.now();
    this.saveSubjects([]);
  }

  /** Removes the saved files once the term is finished */
  remove(): void {
    fs.rmSync(this.termDir, { recursive: true, force: true });
  }

  private getSubjectFile(subject: string): string {
    return path.join(this.subjectsDir, `${subject}.json`);
  }
}
