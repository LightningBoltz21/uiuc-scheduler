import fs from 'fs';
import path from 'path';

const listFiles = (directory: string): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  });

describe('images', () => {
  it('all exist in the public folder', () => {
    const sources = listFiles(path.join(__dirname, 'components')).flatMap(
      (file) =>
        Array.from(
          fs.readFileSync(file, 'utf-8').matchAll(/src="\/([^"]+)"/g),
          ([, source]) => source ?? ''
        )
    );
    expect(
      sources.filter(
        (source) => !fs.existsSync(path.join(__dirname, '../public', source))
      )
    ).toEqual([]);
  });
});
