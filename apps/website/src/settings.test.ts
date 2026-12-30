import fs from 'fs';
import path from 'path';

// The settings of the live site are only filled in when it is deployed.
// If one is missing, the site is built without it, and without an error.

const WORKFLOW = path.join(
  __dirname,
  '../../../.github/workflows/deploy-website.yml'
);
// The live site doesn't need these. They are for trying out changes.
const OPTIONAL = [
  'REACT_APP_AZURE_FUNCTION_URL',
  'REACT_APP_LOCAL_CRAWLER_URL',
  'REACT_APP_PREVIEW',
];

const listFiles = (directory: string): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  });

it('gets all of its settings from the deploy', () => {
  const code = listFiles(__dirname)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => fs.readFileSync(file, 'utf-8'))
    .join('\n');
  const used = new Set(code.match(/\bREACT_APP_\w+/g));
  OPTIONAL.forEach((name) => used.delete(name));

  const workflow = fs.readFileSync(WORKFLOW, 'utf-8');
  const given = Array.from(
    workflow.matchAll(/^ +(REACT_APP_\w+): (.+)$/gm),
    ([, name, value]) => [name, value]
  );
  // Each one has a secret with the same name
  expect(given.sort()).toEqual(
    Array.from(used, (name) => [name, `\${{ secrets.${name} }}`]).sort()
  );
});
