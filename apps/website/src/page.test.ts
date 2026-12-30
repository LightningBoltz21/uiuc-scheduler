import fs from 'fs';
import path from 'path';

describe('public/index.html', () => {
  // It once loaded the analytics of the project this site is based on,
  // which sent every visit to their accounts
  it('loads no scripts or frames from other sites', () => {
    const html = fs.readFileSync(
      path.join(__dirname, '../public/index.html'),
      'utf-8'
    );
    const page = new DOMParser().parseFromString(html, 'text/html');
    expect(page.querySelectorAll('script, iframe')).toHaveLength(0);
    expect(html).not.toContain('googletagmanager');
  });
});
