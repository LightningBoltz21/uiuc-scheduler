import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SCRIPT = path.join(__dirname, '../scripts/removeGoogleFont.js');
const LIBRARY = path.join(
  __dirname,
  '../node_modules/firebaseui/dist/firebaseui.css'
);

describe('removeGoogleFont.js', () => {
  let build = '';
  let cssFile = '';
  beforeEach(() => {
    build = fs.mkdtempSync(path.join(os.tmpdir(), 'google-font-'));
    fs.mkdirSync(path.join(build, 'static/css'), { recursive: true });
    cssFile = path.join(build, 'static/css/main.css');
  });
  afterEach(() => fs.rmSync(build, { recursive: true }));

  const run = (css: string): { status: number | null; stderr: string } => {
    fs.writeFileSync(cssFile, css);
    const env = { ...process.env, BUILD_PATH: build };
    return spawnSync(process.execPath, [SCRIPT], { env, encoding: 'utf-8' });
  };

  it("only removes the font from the sign-in library's styles", () => {
    const css = fs.readFileSync(LIBRARY, 'utf-8');
    const start = css.indexOf('.mdl-button{');
    expect(css.slice(0, start)).toContain('fonts.googleapis.com');

    expect(run(css).status).toBe(0);
    expect(fs.readFileSync(cssFile, 'utf-8')).toBe(css.slice(start));
  });

  it('stops the build if visitors would wait for other styles', () => {
    const { status, stderr } = run('@import url(https://example.com/a.css);');
    expect(status).toBe(1);
    expect(stderr).toContain('main.css makes visitors wait');
  });
});
