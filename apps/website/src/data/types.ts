import { castImmutable, Immutable } from 'immer';

import { Event } from '../types';
import { generateRandomId } from '../utils/misc';

// When the shape of the schedule data changes, add a new version here,
// keep the old version's types, and convert it in `./migrations`.
// Visitors keep whatever they last stored, however old it is.

// These should always be the latest version of schedule data
export const LATEST_SCHEDULE_DATA_VERSION: ScheduleData['version'] = 3;
export type ScheduleData = Version3ScheduleData;
export type TermScheduleData = Version3TermScheduleData;
export type ScheduleVersion = Version3ScheduleVersion;
export type Schedule = Version3Schedule;

// Any version that could be stored. Add the older ones once there are some.
export type AnyScheduleData = ScheduleData;

export const defaultScheduleData: Immutable<ScheduleData> = {
  terms: {},
  version: 3,
};

export const defaultFriendData: Immutable<FriendData> = {
  terms: {},
  info: {},
};

export const defaultFriendInfo: Immutable<{
  name: string;
  email: string;
}> = castImmutable({
  name: '',
  email: '',
});

export const defaultFriendTermData: Immutable<FriendTermData> = {
  accessibleSchedules: {},
};

export const defaultFriendScheduleData: Immutable<FriendScheduleData> = {
  //
};

export const defaultTermScheduleData: Immutable<TermScheduleData> = {
  versions: {},
};

export const defaultSchedule: Immutable<Schedule> = {
  desiredCourses: [],
  pinnedCrns: [],
  excludedCrns: [],
  events: [],
  colorMap: {},
  sortingOptionIndex: 0,
};

export const generateScheduleVersionId = (): string =>
  `sv_${generateRandomId(20)}`;

// Version 3 schedule data (2023-01-22)
// ===================================
// - addition of custom events

export interface Version3ScheduleData {
  terms: Record<string, Version3TermScheduleData>;
  version: 3;
}

export interface Version3TermScheduleData {
  versions: Record<string, Version3ScheduleVersion>;
}

export interface Version3ScheduleVersion {
  name: string;
  friends: Record<string, FriendShareData>;
  createdAt: string;
  schedule: Version3Schedule;
}

export interface FriendShareData {
  status: 'Pending' | 'Accepted';
  email: string;
}

export interface Version3Schedule {
  desiredCourses: string[];
  pinnedCrns: string[];
  excludedCrns: string[];
  events: Event[];
  colorMap: Record<string, string>;
  sortingOptionIndex: number;
}

export type FriendIds = Record<string, string[]>;

export interface FriendTermData {
  accessibleSchedules: FriendIds;
}

export type ApiErrorResponse = {
  message: string;
};

export type FriendInfo = Record<
  string,
  {
    name: string;
    email: string;
  }
>;

export interface FriendData {
  terms: Record<string, FriendTermData>;
  info: FriendInfo;
}

export type RawFriendScheduleData = Record<
  string,
  {
    versions: Record<
      string,
      {
        name: string;
        schedule: Schedule;
      }
    >;
  }
>;

export type FriendScheduleData = Record<
  string,
  {
    name: string;
    email: string;
    versions: Record<
      string,
      {
        name: string;
        schedule: Schedule;
      }
    >;
  }
>;
