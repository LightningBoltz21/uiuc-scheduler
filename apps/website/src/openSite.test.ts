import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SCRIPT = path.join(__dirname, '../scripts/openSite.js');

// Stands in for Chrome. Like the real one, it has other processes, which keep
// writing to its profile for a moment after it is stopped (here, for as long as
// the file "writing" is there).
const FAKE_CHROME = `#!${process.execPath}
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
if (process.argv[2] === 'write') {
  const end = Date.now() + 10000;
  const isWriting = () => fs.existsSync(__dirname + '/writing');
  for (let i = 0; isWriting() && Date.now() < end; i += 1) {
    try {
      fs.mkdirSync(process.argv[3] + '/Default', { recursive: true });
      fs.writeFileSync(process.argv[3] + '/Default/' + i, '');
    } catch {}
  }
  process.exit();
}
const profile = process.argv
  .find((arg) => arg.startsWith('--user-data-dir='))
  .split('=')[1];
spawn(process.execPath, [__filename, 'write', profile], {
  detached: true,
  stdio: 'ignore',
});
const page = { html: process.env.PAGE, text: '', term: 'Made-up term' };
const url = new URL('/open-site-result', process.argv[process.argv.length - 1]);
setTimeout(() => {
  http.request(url, { method: 'POST' }).end(JSON.stringify(page));
}, 300);
setTimeout(() => {}, 10000);
`;

// This starts a few processes, which can take a while on a busy computer
jest.setTimeout(30 * 1000);

describe('openSite.js', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'open-site-test-'));
    fs.writeFileSync(path.join(directory, 'chrome'), FAKE_CHROME, {
      mode: 0o755,
    });
    fs.writeFileSync(path.join(directory, 'writing'), '');
  });
  afterEach(async () => {
    fs.rmSync(path.join(directory, 'writing'), { force: true });
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    // The profiles are in there too
    fs.rmSync(directory, { recursive: true });
  });

  function openSite(page: string): { status: number | null; output: string } {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [SCRIPT, directory],
      {
        encoding: 'utf-8',
        env: {
          ...process.env,
          CHROME: path.join(directory, 'chrome'),
          TMPDIR: directory,
          PAGE: page,
          EXPECT_SIGN_IN: '',
        },
      }
    );
    return { status, output: stdout + stderr };
  }

  it('passes a website that works while Chrome is still closing', () => {
    const { status, output } = openSite(
      '<div class="Header"></div><div class="CourseContainer"></div>' +
        '<div class="meeting"></div>'
    );
    expect(output).toBe('The website works. Made-up term: 1 classes shown.\n');
    expect(status).toBe(0);
  });

  it('fails an empty page', () => {
    fs.rmSync(path.join(directory, 'writing'));
    const { status, output } = openSite('');
    expect(output).toContain('Attempt 3: the page is empty');
    expect(status).toBe(1);
  });
});
