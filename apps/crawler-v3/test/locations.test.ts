import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';

// The crawler reads `data/coordinates.csv` when it starts, which the workflow
// copies from `coordinates.csv`
const csvPath = path.join(__dirname, '..', 'coordinates.csv');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crawler-'));
fs.mkdirSync(path.join(directory, 'data'));
fs.copyFileSync(csvPath, path.join(directory, 'data', 'coordinates.csv'));
process.chdir(directory);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { buildingCoordinates, findBuildingLocation } =
  require('../src/locations') as typeof import('../src/locations');

after(() => {
  process.chdir(__dirname);
  fs.rmSync(directory, { recursive: true });
});

test('reads every building in the list', () => {
  const [, ...rows] = fs.readFileSync(csvPath, 'utf-8').trim().split('\n');
  const names = rows.map(row => row.split('","')[1]);
  assert.deepEqual(names.filter(name => !buildingCoordinates.has(name)), []);
});

test('tells the animal and meat science labs apart', () => {
  assert.deepEqual(findBuildingLocation('150 Animal Sciences Laboratory'), {
    lat: 40.1038003,
    long: -88.2251345
  });
  assert.deepEqual(findBuildingLocation('131 Meat Science Laboratory'), {
    lat: 40.0995003,
    long: -88.223104
  });
});
