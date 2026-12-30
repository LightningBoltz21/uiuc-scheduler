import path from 'path';
import { compile } from 'sass';

it('only uses white text in dark mode', () => {
  const { css } = compile(path.join(__dirname, 'stylesheet.scss'));
  const whiteRules = css
    .split('}')
    .filter((rule) => /[^-]color: (white|#fff(fff)?);/i.test(rule));
  expect(whiteRules).not.toHaveLength(0);
  whiteRules.forEach((rule) => expect(rule).toContain('body.dark'));
});
