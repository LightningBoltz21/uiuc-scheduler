import { scrapeSubject, scrapeSubjects, BlockedPageError } from './scraper';
import {
  buildTermData,
  validateTermData,
  writeTermData,
  writeIndex,
  TermValidationError
} from './writer';
import { getIntConfig, discoverLatestTerms, getTermCode, getTermName } from './utils';
import { CrawlProgress } from './progress';
import { ScrapedCourse, TermInfo } from './types';
import * as path from 'path';

/**
 * Configuration from environment variables
 */
const SPECIFIED_TERMS = process.env.SPECIFIED_TERMS?.split(',').map(termStr => {
  const [year, term] = termStr.trim().split('/');
  return { year, term };
});

const REQUEST_DELAY_MS = getIntConfig('REQUEST_DELAY_MS') ?? 500;
const MAX_SUBJECTS = getIntConfig('MAX_SUBJECTS') ?? null; // null = all subjects
const OUTPUT_DIR = path.join(__dirname, '..', 'data');

/**
 * Sleep for specified milliseconds with optional jitter to appear more human
 * @param ms - Base milliseconds to sleep
 * @param jitterPercent - Percentage of jitter (0-1), default 0.3 = ±30%
 */
function sleep(ms: number, jitterPercent: number = 0.3): Promise<void> {
  // Add random jitter to make requests less predictable
  const jitter = ms * jitterPercent * (Math.random() * 2 - 1);
  const actualDelay = Math.max(100, ms + jitter); // Minimum 100ms
  return new Promise(resolve => setTimeout(resolve, actualDelay));
}

/**
 * Main entry point for UIUC Crawler v3
 */
async function main() {
  console.log('🚀 UIUC Crawler v3 - Bulk Scraping Mode\n');
  console.log(`Configuration:`);
  console.log(`  - REQUEST_DELAY_MS: ${REQUEST_DELAY_MS}`);
  console.log(`  - OUTPUT_DIR: ${OUTPUT_DIR}\n`);
  
  // Determine which terms to scrape
  const termsToScrape = SPECIFIED_TERMS || await discoverLatestTerms(2);
  
  if (termsToScrape.length === 0) {
    // Course Explorer always lists terms, so this means the listing pages
    // came back empty or failed. Exit as retryable rather than as a success.
    console.error('❌ No terms to scrape');
    process.exitCode = 1;
    return;
  }

  console.log(`📅 Terms to scrape:`);
  termsToScrape.forEach(({ year, term }) => {
    console.log(`  - ${getTermName(year, term)} (${year}/${term})`);
  });
  console.log();

  const completedTerms: TermInfo[] = [];
  // A retryable failure (network error, 403) means the run should be resumed.
  // A term whose data was rejected by validation is not counted here.
  let anyTermFailed = false;

  for (const { year, term } of termsToScrape) {
    const termCode = getTermCode(year, term);
    const termName = getTermName(year, term);
    console.log(`\n📅 Processing ${termName}...`);

    const progress = new CrawlProgress(path.join(OUTPUT_DIR, termCode));
    try {
      if (progress.getSubjects().length === 0) {
        progress.saveSubjects(await scrapeSubjects(year, term));
      }
      // MAX_SUBJECTS is for testing
      const subjects = progress.getSubjects().slice(0, MAX_SUBJECTS ?? undefined);

      const scraped: ScrapedCourse[] = [];
      for (const [index, subject] of subjects.entries()) {
        let courses = progress.getCourses(subject);
        const isSaved = courses !== null;
        if (!courses) {
          // Delay before each request for rate limiting (with jitter)
          await sleep(REQUEST_DELAY_MS);
          courses = await scrapeSubject(year, term, subject);
          progress.saveCourses(subject, courses);
        }
        scraped.push(...courses);
        console.log(
          `  ${isSaved ? '⏭️  Already scraped' : '✅'} ${subject}: ` +
          `${courses.length} courses (${index + 1}/${subjects.length} subjects)`
        );
      }

      // Refuse to publish obviously broken output (see `validateTermData`).
      // Without this, a parsing regression looks like a successful run and
      // replaces good data on the live site with empty course listings.
      const termData = buildTermData(scraped);
      validateTermData(termData, termCode, OUTPUT_DIR);
      writeTermData(termData, termCode, OUTPUT_DIR);
      progress.remove();

      completedTerms.push({ term: termCode, name: termName });
      console.log(`✨ ${termName} complete: ${scraped.length} courses`);
    } catch (error: any) {
      console.error(`\n❌ Failed to process ${term} ${year}:`, error.stack ?? error);

      if (error instanceof TermValidationError) {
        // The saved subjects produced output we refuse to publish. Resuming
        // them would rebuild the same output and fail again on every retry, so
        // start this term from scratch next time.
        progress.restart();
        console.error(`   Discarded ${termName}'s progress; the next run re-scrapes it from scratch.`);
      } else {
        anyTermFailed = true;
        if (error instanceof BlockedPageError || [403, 429].includes(error?.response?.status)) {
          // The next term would be blocked too
          console.error('🛑 Blocked by Course Explorer; stopping so the next run can resume.');
          break;
        }
      }
    }
  }

  console.log(`\n${completedTerms.length}/${termsToScrape.length} terms completed`);

  // Exit codes, read by .github/workflows/crawl-v3.yml:
  //   1 = retryable (network error or 403); progress was saved, resume soon
  //   2 = some term was rejected; its progress was discarded, and retrying
  //       immediately would not change the result
  if (anyTermFailed) {
    console.log('⚠️  index.json was left as it is');
    process.exitCode = 1;
    return;
  }
  // A term that was rejected (often one Course Explorer lists before its
  // sections are posted) is left out of the index instead of holding back the
  // others. Previously published terms whose files still exist stay listed.
  if (completedTerms.length > 0) writeIndex(completedTerms, OUTPUT_DIR);
  if (completedTerms.length < termsToScrape.length) process.exitCode = 2;
}

// Run the crawler
main().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});
