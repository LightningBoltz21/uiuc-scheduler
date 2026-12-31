// Plain Node script (no TypeScript), run by `yarn build`
/* eslint-disable @typescript-eslint/no-var-requires */

/**
 * Removes a font by Google from the finished website's styles.
 *
 * The sign-in form's library asks for it. Browsers don't show anything until
 * they have an answer, so everyone waited for a font that only this form used.
 * The form has the website's own font now (`LoginModal/stylesheet.scss`).
 */
const fs = require('fs');
const path = require('path');

const GOOGLE_FONT = /@import url\(https:\/\/fonts\.googleapis\.com\/[^)]*\);?/g;

const directory = path.join(process.env.BUILD_PATH || 'build', 'static/css');
fs.readdirSync(directory)
  .filter((file) => file.endsWith('.css'))
  .forEach((file) => {
    const css = fs.readFileSync(path.join(directory, file), 'utf-8');
    const newCss = css.replace(GOOGLE_FONT, '');
    if (newCss.includes('@import')) {
      throw new Error(`${file} makes visitors wait for another stylesheet`);
    }
    if (newCss !== css) fs.writeFileSync(path.join(directory, file), newCss);
  });
