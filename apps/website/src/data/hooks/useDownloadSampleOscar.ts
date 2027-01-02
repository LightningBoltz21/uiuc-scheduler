import axios from 'axios';
import { useEffect, useState } from 'react';
import useLocalStorageState from 'use-local-storage-state';

import { Oscar } from '../beans';
import buildSampleSchedule from '../sampleCourses';
import {
  SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY,
  SampleScheduleRecord,
  defaultSampleScheduleRecord,
} from '../sampleSchedule';
import { CRAWLER_BASE_URL } from '../../constants';
import { CrawlerTermData } from '../../types';
import takeEarlyResponse from '../../utils/earlyCourseData';

/**
 * Downloads only the courses that a first-time visitor's schedule can start
 * with. They are in a file of about 10 KB, so they are here long before
 * the whole term (about 250 KB) is.
 *
 * Returns `null` until then, for anyone who has been here before,
 * and if the sample schedule can't be made from only these courses.
 * Problems are ignored, because the whole term is on its way anyway.
 */
export default function useDownloadSampleOscar(term: string): Oscar | null {
  const [{ status }] = useLocalStorageState<SampleScheduleRecord>(
    SAMPLE_SCHEDULE_LOCAL_STORAGE_KEY,
    { defaultValue: defaultSampleScheduleRecord, storageSync: true }
  );
  // The status changes as soon as the sample schedule has been made
  const [isFirstVisit] = useState(status === 'none');
  const [sampleOscar, setSampleOscar] = useState<Oscar | null>(null);

  useEffect(() => {
    if (!isFirstVisit) return undefined;

    let isCancelled = false;
    const sampleUrl = `${CRAWLER_BASE_URL}/${term}.sample.json`;
    const loadSample = async (): Promise<CrawlerTermData> => {
      const early = await takeEarlyResponse(sampleUrl);
      if (early !== null) {
        try {
          return (await early.json()) as CrawlerTermData;
        } catch {
          // Fall back to a normal download
        }
      }
      const { data } = await axios.get<CrawlerTermData>(sampleUrl);
      return data;
    };

    loadSample()
      .then((data) => {
        const oscar = new Oscar(data, term, true);
        if (isCancelled || buildSampleSchedule(oscar) === null) return;
        setSampleOscar(oscar);
      })
      .catch(() => undefined);
    return (): void => {
      isCancelled = true;
    };
  }, [isFirstVisit, term]);

  return sampleOscar?.term === term ? sampleOscar : null;
}
