import produce, { castDraft, Immutable } from 'immer';
import isEqual from 'lodash/isEqual';

import { getNextVersionName } from '../utils/misc';
import { SeededSampleSchedule } from './sampleSchedule';
import { ScheduleData } from './types';

/**
 * Adds the schedules that someone made before signing in to those in their
 * account. They would be lost otherwise: once signed in, only the account's
 * schedules are shown, and signing out clears this browser.
 * @param sample - the sample courses in this browser, which are left out
 */
export default function addGuestSchedules(
  accountData: Immutable<ScheduleData>,
  guestData: Immutable<ScheduleData>,
  sample: SeededSampleSchedule | null
): Immutable<ScheduleData> {
  return produce(accountData, (draft) => {
    Object.entries(guestData.terms).forEach(([term, { versions }]) => {
      const accountVersions = accountData.terms[term]?.versions ?? {};
      const names = Object.values(accountVersions).map(({ name }) => name);

      Object.entries(versions).forEach(([id, version]) => {
        const { desiredCourses, events } = version.schedule;
        const isEmpty = desiredCourses.length === 0 && events.length === 0;
        const isSample =
          id === sample?.version &&
          events.length === 0 &&
          isEqual(desiredCourses, sample.courseIds);
        const isInAccount =
          id in accountVersions ||
          Object.values(accountVersions).some(({ schedule }) =>
            isEqual(schedule, version.schedule)
          );
        if (isEmpty || isSample || isInAccount) return;

        const name = names.includes(version.name)
          ? getNextVersionName(names)
          : version.name;
        names.push(name);
        draft.terms[term] = {
          versions: {
            ...draft.terms[term]?.versions,
            [id]: { ...castDraft(version), name },
          },
        };
      });
    });
  });
}
