import * as fs from 'fs';
import * as path from 'path';

export interface Location {
  lat: number;
  long: number;
}

/**
 * Reads the coordinates of each building from data/coordinates.csv.
 * The titles in it are spelled like in Course Explorer.
 */
function loadCoordinates(): Map<string, Location> {
  const coordinates = new Map<string, Location>();
  const csvPath = path.join(process.cwd(), 'data', 'coordinates.csv');
  if (!fs.existsSync(csvPath)) {
    console.warn('⚠️  data/coordinates.csv not found, classes will have no location');
    return coordinates;
  }

  for (const line of fs.readFileSync(csvPath, 'utf-8').split('\n').slice(1)) {
    // "Place ID","Title","Latitude","Longitude", "Address"
    const [, title, lat, long] = [...line.matchAll(/"([^"]*)"/g)].map(match => match[1]);
    if (title) coordinates.set(title, { lat: Number(lat), long: Number(long) });
  }
  console.log(`📍 Loaded ${coordinates.size} building coordinates`);
  return coordinates;
}

export const buildingCoordinates = loadCoordinates();

const missingBuildings = new Set<string>();

/**
 * Returns the coordinates of a building, or null if they're unknown.
 * It doesn't guess from similar names: that put classes in the wrong place,
 * and nobody noticed. Unknown buildings are listed at the end of the crawl.
 */
export function findBuildingLocation(building: string): Location | null {
  const location = buildingCoordinates.get(building);
  if (!location) missingBuildings.add(building);
  return location ?? null;
}

export function logMissingLocations(): void {
  if (missingBuildings.size === 0) return;
  console.log(`\n⚠️  Missing coordinates for ${missingBuildings.size} buildings:`);
  [...missingBuildings].sort().forEach(building => console.log(`   - "${building}"`));
  console.log('\nTo add coordinates, edit apps/crawler-v3/coordinates.csv');
}
