import addGuestSchedules from './addGuestSchedules';
import { SeededSampleSchedule } from './sampleSchedule';
import { defaultSchedule, Schedule, ScheduleData } from './types';

const TERM = '202702';

function makeData(
  versions: Record<string, [name: string, schedule: Partial<Schedule>]>,
  term = TERM
): ScheduleData {
  return {
    version: 3,
    terms: {
      [term]: {
        versions: Object.fromEntries(
          Object.entries(versions).map(([id, [name, schedule]]) => [
            id,
            {
              name,
              friends: {},
              createdAt: '2026-12-01T00:00:00.000Z',
              schedule: { ...(defaultSchedule as Schedule), ...schedule },
            },
          ])
        ),
      },
    },
  };
}

/** Like { guest: 'Secondary: CS 225' } */
const summarize = (
  data: ReturnType<typeof addGuestSchedules>,
  term = TERM
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(data.terms[term]?.versions ?? {}).map(
      ([id, { name, schedule }]) => [
        id,
        `${name}: ${schedule.desiredCourses.join()}`,
      ]
    )
  );

const guest = makeData({ guest: ['Primary', { desiredCourses: ['CS 225'] }] });

describe('addGuestSchedules', () => {
  it("adds a schedule next to the account's, with a name of its own", () => {
    const account = makeData({
      cloud: ['Primary', { desiredCourses: ['MATH 241'] }],
    });
    expect(summarize(addGuestSchedules(account, guest, null))).toEqual({
      cloud: 'Primary: MATH 241',
      guest: 'Secondary: CS 225',
    });
  });

  it('adds a term that the account has no schedules for', () => {
    const account = makeData(
      { cloud: ['Primary', { desiredCourses: ['MATH 241'] }] },
      '202608'
    );
    const result = addGuestSchedules(account, guest, null);
    expect(summarize(result)).toEqual({ guest: 'Primary: CS 225' });
    expect(result.terms['202608']).toBe(account.terms['202608']);
  });

  it('adds a schedule that only has events', () => {
    const work = {
      id: '1',
      name: 'Work',
      period: { start: 600, end: 660 },
      days: ['M'],
    };
    const events = makeData({ guest: ['Primary', { events: [work] }] });
    const result = addGuestSchedules(makeData({}), events, null);
    expect(result.terms[TERM]?.versions['guest']?.schedule.events).toEqual([
      work,
    ]);
  });

  it("keeps the account's version of a schedule that it already has", () => {
    const newer = makeData({
      guest: ['Fall plan', { desiredCourses: ['CS 225', 'CS 374'] }],
    });
    expect(addGuestSchedules(newer, guest, null)).toBe(newer);

    const same = makeData({ cloud: ['Mine', { desiredCourses: ['CS 225'] }] });
    expect(addGuestSchedules(same, guest, null)).toBe(same);
  });

  it('leaves out empty schedules and untouched sample courses', () => {
    const account = makeData({ cloud: ['Primary', {}] });
    const empty = makeData({ guest: ['Primary', {}] });
    expect(addGuestSchedules(account, empty, null)).toBe(account);

    const sample: SeededSampleSchedule = {
      status: 'seeded',
      seededAt: '',
      term: TERM,
      version: 'guest',
      courseIds: ['CS 225'],
    };
    expect(addGuestSchedules(account, guest, sample)).toBe(account);

    const changed = makeData({
      guest: ['Primary', { desiredCourses: ['CS 225', 'ECON 102'] }],
    });
    expect(summarize(addGuestSchedules(account, changed, sample))).toEqual({
      cloud: 'Primary: ',
      guest: 'Secondary: CS 225,ECON 102',
    });
  });
});
