import { scrapeSubject, scrapeSubjects, BlockedPageError } from './scraper';
import { DataWriter, validateTermData, TermValidationError } from './writer';
import { getIntConfig, discoverLatestTerms, getTermCode, getTermName } from './utils';
import { 
  ProgressManager, 
  writeIndexTemp, 
  promoteIndexTemp
} from './progress';
import { Course } from './types';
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

  // Write indextemp.json with discovered terms
  console.log('📝 Writing indextemp.json with discovered terms...');
  const terms = termsToScrape.map(({ year, term }) => ({
    term: getTermCode(year, term),
    name: getTermName(year, term)
  }));
  writeIndexTemp(terms, OUTPUT_DIR);
  console.log('✅ indextemp.json written (will promote to index.json at the end of the run)\n');

  const completedTerms: string[] = [];
  // A retryable failure (network error, 403) means the run should be resumed.
  // A term whose data was rejected by validation is not counted here.
  let anyTermFailed = false;

  for (const { year, term } of termsToScrape) {
    const termCode = getTermCode(year, term);
    const termName = getTermName(year, term);
    
    console.log(`\n${'='.repeat(60)}`);
    console.log(`📅 Processing ${termName.toUpperCase()}...`);
    console.log('='.repeat(60) + '\n');
    
    // Initialize progress manager for this term
    const progressManager = new ProgressManager(OUTPUT_DIR, termCode, termName, year, term);
    
    // Check for existing progress
    console.log('🔍 Checking for existing progress...');
    progressManager.logResumeStatus();
    
    try {
      // Step 1: Get all subjects
      console.log('\n🔍 Step 1: Discovering subjects...');
      let subjects: string[];
      
      // Check if we have cached subjects in progress
      const cachedSubjects = progressManager.getCachedSubjects();
      if (cachedSubjects && cachedSubjects.length > 0) {
        subjects = cachedSubjects;
        console.log(`  ✓ Loaded ${subjects.length} subjects from cache (skipped HTTP request)`);
      } else {
        subjects = await scrapeSubjects(year, term);
        console.log(`  ✓ Discovered ${subjects.length} subjects`);
        
        // Cache subjects in progress file
        progressManager.cacheSubjects(subjects);
      }
      
      // Apply MAX_SUBJECTS limit if set
      if (MAX_SUBJECTS !== null && subjects.length > MAX_SUBJECTS) {
        console.log(`  ⚠️  Limiting to first ${MAX_SUBJECTS} subjects (testing mode)`);
        subjects = subjects.slice(0, MAX_SUBJECTS);
      }
      
      if (subjects.length === 0) {
        console.log(`  ⚠️  No subjects found for ${term} ${year}, skipping...`);
        continue;
      }

      // Step 2: Get every course of each subject, saving after each one so that
      // a run that is blocked partway through resumes where it stopped
      console.log('\n🔍 Step 2: Scraping subjects (with write-through caching)...\n');
      progressManager.updateTotalSubjects(subjects.length);

      for (const [index, subject] of subjects.entries()) {
        if (progressManager.isSubjectCompleted(subject)) {
          console.log(`  ⏭️  ${subject}: Skipping (already complete)`);
          continue;
        }

        // Delay before each request for rate limiting (with jitter)
        await sleep(REQUEST_DELAY_MS);
        const scraped = await scrapeSubject(year, term, subject);

        const writer = new DataWriter();
        const courses: Record<string, Course> = {};
        for (const course of scraped) {
          courses[`${course.subject} ${course.number}`] = writer.convertCourse(course);
        }
        progressManager.saveSubjectFile(subject, courses, writer.generateTermData(courses).caches);
        progressManager.markSubjectCompleted(subject, scraped.length);
        console.log(`  ✅ ${subject}: ${scraped.length} courses (${index + 1}/${subjects.length} subjects)`);
      }

      // Step 3: Merge all subject files and generate final term JSON
      console.log('\n📦 Step 3: Merging all subjects and building final term data...');
      
      // Merge all subject files - includes courses and caches
      const merged = progressManager.mergeAllSubjects();
      const allCourses = merged.courses;
      const mergedCaches = merged.caches;
      
      // Build final term data with merged caches
      const termData = {
        courses: allCourses,
        caches: mergedCaches,
        updatedAt: new Date().toISOString(),
        version: 3
      };
      
      const totalCourses = Object.keys(allCourses).length;

      console.log(`  ✓ Total courses: ${totalCourses}`);
      console.log(`  ✓ Cached periods: ${mergedCaches.periods.length}`);
      console.log(`  ✓ Cached locations: ${mergedCaches.locations.length}`);
      console.log(`  ✓ Cached scheduleTypes: ${mergedCaches.scheduleTypes.length}`);

      // Refuse to publish obviously broken output (see `validateTermData`).
      // Without this, a parsing regression looks like a successful run and
      // replaces good data on the live site with empty course listings.
      console.log('\n🔎 Validating scraped data...');
      validateTermData(termData, termCode, OUTPUT_DIR);
      const totalSections = Object.values(allCourses).reduce(
        (sum, course) => sum + Object.keys(course[1]).length,
        0
      );
      console.log(`  ✓ ${totalCourses} courses / ${totalSections} sections`);

      // Write final term data JSON
      console.log('\n💾 Writing final output file...');
      const finalWriter = new DataWriter();
      finalWriter.writeTermData(termData, termCode, OUTPUT_DIR);
      
      // Cleanup temporary files
      console.log('🧹 Cleaning up temporary files...');
      progressManager.cleanup();

      completedTerms.push(termCode);
      console.log(`\n✨ ${termName} complete!`);

    } catch (error: any) {
      console.error(`\n❌ Failed to process ${term} ${year}:`, error.stack ?? error);

      if (error instanceof TermValidationError) {
        // The cached data produced output we refuse to publish. Resuming the
        // same cache would rebuild the same output and fail again on every
        // retry, so start this term from scratch next time.
        progressManager.reset();
        console.error(`   Discarded ${termName}'s resume cache; the next run re-scrapes it from scratch.`);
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

  // Final index.json handling
  console.log('\n' + '='.repeat(60));

  const allTermsCompleted = completedTerms.length === termsToScrape.length;

  if (!anyTermFailed && completedTerms.length > 0) {
    // Publish every term that completed. A term that was rejected (often one
    // Course Explorer lists before its sections are posted) is left out of the
    // index instead of holding back the others. Previously published terms
    // whose files still exist stay listed either way.
    if (allTermsCompleted) {
      console.log('✅ All terms completed successfully!');
    } else {
      console.log(`⚠️  Only ${completedTerms.length}/${termsToScrape.length} terms completed; publishing those`);
      writeIndexTemp(
        terms.filter(entry => completedTerms.includes(entry.term)),
        OUTPUT_DIR
      );
    }
    console.log('📝 Promoting indextemp.json → index.json...');

    if (promoteIndexTemp(OUTPUT_DIR)) {
      console.log('✅ index.json updated');
    } else {
      console.error('❌ Failed to promote index.json');
    }
  } else {
    console.log(`⚠️  Not all terms completed (${completedTerms.length}/${termsToScrape.length})`);
    console.log('   indextemp.json NOT promoted to index.json');
    console.log('   Existing index.json (if any) remains unchanged');
  }
  
  console.log('='.repeat(60));

  console.log('\n✨ Crawling session complete!\n');
  console.log(`📂 Output directory: ${OUTPUT_DIR}`);
  console.log(`📄 Files created/updated:`);
  completedTerms.forEach(termCode => {
    console.log(`   - ${termCode}.json`);
  });
  if (!anyTermFailed && completedTerms.length > 0) {
    console.log(`   - index.json`);
  } else {
    console.log(`   - indextemp.json (not promoted)`);
  }

  // Exit codes, read by .github/workflows/crawl-v3.yml:
  //   1 = retryable (network error or 403); progress was saved, resume soon
  //   2 = some term was rejected or skipped; its cache was reset, and
  //       retrying immediately would not change the result
  if (anyTermFailed) {
    process.exitCode = 1;
  } else if (!allTermsCompleted) {
    process.exitCode = 2;
  }
}

// Run the crawler
main().catch(error => {
  console.error('\n❌ Fatal error:', error);
  process.exit(1);
});
