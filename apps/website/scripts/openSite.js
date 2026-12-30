// Plain Node script (no TypeScript), run by the deploy workflow
/* eslint-disable
     no-console,
     @typescript-eslint/no-floating-promises,
     @typescript-eslint/no-var-requires,
     @typescript-eslint/no-unsafe-argument,
     @typescript-eslint/no-unsafe-assignment,
     @typescript-eslint/no-unsafe-call,
     @typescript-eslint/no-unsafe-member-access,
     @typescript-eslint/no-unsafe-return,
     @typescript-eslint/restrict-template-expressions */

/**
 * Opens the finished website in Chrome like someone who visits it for the first
 * time, and fails if it doesn't show the sample schedule.
 *
 * The tests only look at parts of the source code. This is the last chance to
 * notice a white page, missing files or broken course data before visitors do.
 *
 * Nothing is sent to the internet: Chrome can only reach the files in the
 * directory. If there is no course data in it, this makes up some.
 *
 * Usage: node scripts/openSite.js <directory>
 * Chrome is found by itself on GitHub and on a Mac. Otherwise, set CHROME.
 * With EXPECT_SIGN_IN, it also fails if there is no way to sign in, which is
 * what happens if the website was built without its Firebase keys.
 */
const { spawn } = require('child_process');
const events = require('events');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const sampleCourseIds = require('../src/data/sampleCourseIds.json');

const CHROME =
  process.env.CHROME ||
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : 'google-chrome');
const MAX_ATTEMPTS = 3;
// How long Chrome can take to start, and to show a schedule after that
const START_MS = 30 * 1000;
const PATIENCE_MS = 20 * 1000;
// With fewer sample courses than this, there may be no sample schedule. The
// winter term only has a few courses, and it's the newest one in the fall.
const ENOUGH_COURSES = 4;
// The website downloads its course data from here, even on other addresses
const LIVE_SITE = 'https://uiucscheduler.org';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
};

/** Makes up a term in the crawler's format, with one class for each course */
function makeUpData() {
  const periods = sampleCourseIds.map((_, i) => `${9 + i}00 - ${9 + i}50`);
  const courses = sampleCourseIds.map((id, i) => [
    id,
    [id, { A: [`1000${i}`, [[i, 'MWF', '1 Hall', -1, [], -1, -1, -1]], 3, 0] }],
  ]);
  const term = {
    courses: Object.fromEntries(courses),
    caches: {
      periods,
      dateRanges: [],
      scheduleTypes: ['Lecture'],
      locations: [],
    },
    updatedAt: new Date().toISOString(),
    version: 3,
  };
  return {
    'index.json': { terms: [{ term: '202702', name: 'Made-up term' }] },
    '202702.json': term,
    '202702.sample.json': term,
  };
}

/**
 * Runs in the page. It sends the page back once there is a class on the
 * calendar, or if there is none after a while.
 */
function watchPage(patienceMs) {
  const errors = [];
  window.addEventListener('error', ({ message }) => errors.push(message));
  window.addEventListener('unhandledrejection', ({ reason }) =>
    errors.push(String(reason))
  );
  const start = Date.now();
  const timer = setInterval(() => {
    const isDone = document.querySelector('.Calendar .meeting') !== null;
    if (!isDone && Date.now() - start < patienceMs) return;
    clearInterval(timer);
    const { outerHTML: html } = document.body;
    const text = document.body.innerText;
    const term = document.querySelector('.Header .semester .text')?.textContent;
    const body = JSON.stringify({ html, text, term, errors });
    fetch('/open-site-result', { method: 'POST', body });
  }, 200);
}
const WATCH_PAGE = `<script>(${watchPage})(${PATIENCE_MS})</script>`;

/** Gets the course data that is published with the website, by file name */
function readData(directory) {
  if (!fs.existsSync(path.join(directory, 'index.json'))) return makeUpData();
  const files = fs.readdirSync(directory);
  return Object.fromEntries(
    files
      .filter((file) => /^(index|\d{6}(\.sample)?)\.json$/.test(file))
      .map((file) => [
        file,
        JSON.parse(fs.readFileSync(path.join(directory, file), 'utf-8')),
      ])
  );
}

/** Serves the website, with a `page` event when the page sends itself back */
function serve(directory, data) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const file = path.join(directory, name);
    const headers = { 'Content-Type': TYPES[path.extname(name)] || '' };
    if (request.method === 'POST') {
      let body = '';
      request.on('data', (chunk) => {
        body += chunk;
      });
      request.on('end', () => {
        response.end();
        server.emit('page', JSON.parse(body));
      });
    } else if (data[name] !== undefined) {
      response.writeHead(200, headers).end(JSON.stringify(data[name]));
    } else if (file.startsWith(directory) && fs.existsSync(file)) {
      let content = fs.readFileSync(file);
      if (name.endsWith('.js')) {
        const { port } = server.address();
        content = content
          .toString()
          .split(LIVE_SITE)
          .join(`http://localhost:${port}`);
      } else if (name === 'index.html') {
        content = content.toString().replace('<head>', `<head>${WATCH_PAGE}`);
      }
      response.writeHead(200, headers).end(content);
    } else {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, 'localhost', () => resolve(server));
  });
}

/** Opens the website in Chrome, and gets what the page sends back */
async function openPage(server) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'open-site-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--window-size=1400,1000',
      `--user-data-dir=${profile}`,
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
      `http://localhost:${server.address().port}/`,
    ],
    { stdio: 'ignore' }
  );
  const closed = new Promise((resolve) => {
    chrome.on('error', ({ message }) => resolve({ failure: message }));
    chrome.on('exit', (code) => resolve({ failure: `it stopped (${code})` }));
  });
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(
      () => resolve({ failure: 'it never opened the page' }),
      START_MS + PATIENCE_MS
    );
  });
  const sent = events.once(server, 'page').then(([page]) => page);
  const answer = await Promise.race([sent, closed, timeout]);
  clearTimeout(timer);
  chrome.kill('SIGKILL');
  await closed;
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {
    // Chrome's other processes can still be writing to it. The operating
    // system cleans it up later, so that's no reason to fail.
  }
  return answer;
}

/** Counts the courses that have sections */
const countCourses = ({ courses }) =>
  Object.values(courses).filter(
    ([, sections]) => Object.keys(sections ?? {}).length > 0
  ).length;

/** Says what is wrong with the page, or nothing */
function findProblem({ failure, html, term: termName }, data) {
  if (failure !== undefined) return `Chrome failed: ${failure}`;
  if (!html.includes('class="Header"')) return 'the page is empty';
  if (html.includes('Something went wrong')) return 'it shows an error';
  if (!html.includes('class="CourseContainer"')) return 'it never loads';
  if (process.env.EXPECT_SIGN_IN && !html.includes('account-dropdown')) {
    return 'nobody can sign in';
  }

  const { term } = data['index.json'].terms.find(
    ({ name }) => name === termName
  );
  if (countCourses(data[`${term}.json`]) === 0) return `${term} is empty`;
  const hasClasses = /class="meeting[ "]/.test(html);
  const sample = data[`${term}.sample.json`];
  if (sample === undefined) return `${term} has no sample courses`;
  if (!hasClasses && countCourses(sample) >= ENOUGH_COURSES) {
    return 'the calendar is empty';
  }
  return null;
}

async function openSite(directory) {
  const data = readData(path.resolve(directory));
  const server = await serve(path.resolve(directory), data);
  let problem = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    // Only one at a time
    // eslint-disable-next-line no-await-in-loop
    const page = await openPage(server);
    problem = findProblem(page, data);
    if (problem === null) {
      const { length } = page.html.match(/class="meeting[ "]/g) ?? [];
      console.log(`The website works. ${page.term}: ${length} classes shown.`);
      break;
    }
    console.error(`Attempt ${attempt}: ${problem}`);
    if (page.failure === undefined) {
      console.error(`Script errors: ${JSON.stringify(page.errors)}`);
      console.error(`The page says: ${page.text.slice(0, 500)}`);
    }
  }
  server.closeAllConnections?.();
  server.close();
  if (problem !== null) process.exitCode = 1;
}

const directory = process.argv[2];
if (!directory) throw new Error('Usage: openSite.js <directory>');
openSite(directory);
