import migrateScheduleData from '.';
import { AnyScheduleData, defaultScheduleData } from '../types';

describe('migrateScheduleData', () => {
  it('starts a new visitor on the default data', () => {
    expect(migrateScheduleData(null)).toEqual(defaultScheduleData);
  });

  it('returns data of the latest version as it is', () => {
    const data: AnyScheduleData = {
      terms: { '202702': { versions: {} } },
      version: 3,
    };
    expect(migrateScheduleData(data)).toBe(data);
  });

  it('throws an error for a version it does not know', () => {
    const data = { terms: {}, version: 2 } as unknown as AnyScheduleData;
    expect(() => migrateScheduleData(data)).toThrow(
      'unknown schedule data version'
    );
  });
});
