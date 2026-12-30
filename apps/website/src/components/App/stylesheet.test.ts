import path from 'path';
import { compile } from 'sass';

it("doesn't let the browser scroll the page away from under the header", () => {
  // The invisible calendar of the image export is next to the page, and Safari
  // scrolls to it when it finds text there. `hidden` only stops people.
  const { css } = compile(path.join(__dirname, 'stylesheet.scss'));
  const [, rules = ''] = /\.App \{([^}]*)\}/.exec(css) ?? [];
  const values = Array.from(
    rules.matchAll(/overflow: (\w+)/g),
    (rule) => rule[1]
  );
  // Older browsers skip the last one, since they don't know it
  expect(values).toEqual(['hidden', 'clip']);
});
