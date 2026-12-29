import { ErrorWithFields } from '../../log';
import {
  AnyScheduleData,
  LATEST_SCHEDULE_DATA_VERSION,
  ScheduleData,
} from '../types';

/**
 * Turns stored schedule data (or `null` for a new visitor) into the latest
 * version. If it can't, it throws an error, so that the stored data is kept.
 *
 * Version 3 is the only one this site has ever stored.
 * When adding version 4, convert version 3 here.
 */
export default function migrateScheduleData(
  rawScheduleData: AnyScheduleData | null
): ScheduleData {
  if (rawScheduleData === null) {
    return { version: LATEST_SCHEDULE_DATA_VERSION, terms: {} };
  }

  const { version }: { version: number } = rawScheduleData;
  if (version !== LATEST_SCHEDULE_DATA_VERSION) {
    throw new ErrorWithFields({
      message: 'unknown schedule data version',
      fields: { version },
    });
  }
  return rawScheduleData;
}
