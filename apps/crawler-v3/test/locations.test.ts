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

test('knows where buildings are by their name in Course Explorer', () => {
  assert.deepEqual(findBuildingLocation('Animal Sciences Laboratory'), {
    lat: 40.1038003,
    long: -88.2251345
  });
  assert.ok(findBuildingLocation('Smith Memorial Hall'));
});

test('never guesses a building from a similar name', () => {
  assert.equal(findBuildingLocation('Animal Sciences Lab'), null);
  assert.equal(findBuildingLocation('Undergraduate Library'), null);
});

test('no two buildings are in the same place', () => {
  const places = new Map<string, string>();
  const doubles: string[][] = [];
  buildingCoordinates.forEach(({ lat, long }, name) => {
    // About 10 meters
    const place = `${lat.toFixed(4)},${long.toFixed(4)}`;
    const other = places.get(place);
    if (other) doubles.push([other, name]);
    places.set(place, name);
  });
  assert.deepEqual(doubles, []);
});

test('every building is in Champaign or Urbana', () => {
  const outside = [...buildingCoordinates].filter(
    ([, { lat, long }]) =>
      !(lat > 40.08 && lat < 40.13 && long > -88.26 && long < -88.19)
  );
  assert.deepEqual(outside, []);
});
