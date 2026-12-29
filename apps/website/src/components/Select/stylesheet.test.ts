import fs from 'fs';
import path from 'path';
import { compile } from 'sass';

const { css } = compile(path.join(__dirname, 'stylesheet.scss'));

describe('Select styles', () => {
  it('always shows the buttons of an option on touch screens', () => {
    const [, touchRules] = css.split('@media (hover: none)');
    expect(touchRules).toMatch(/\.option__action-button \{\s*display: flex;/);
  });

  it('only styles parts of an option that exist', () => {
    const component = fs.readFileSync(
      path.join(__dirname, 'index.tsx'),
      'utf8'
    );
    const classNames = css.match(/option_[\w-]+/g) ?? [];
    expect(
      classNames.filter((className) => !component.includes(className))
    ).toEqual([]);
  });
});
