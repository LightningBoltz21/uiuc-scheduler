import axios from 'axios';

import { disableLogging } from '../../utils/tests';
import { makeCourse, makeOscar, makeSection } from '../../utils/testOscar';
import Section, { Seating } from './Section';

const MINUTE = 60 * 1000;
const TERM = '202702';

const makeAl1 = (): Section => {
  const oscar = makeOscar(
    { 'CS 225': makeCourse('Data', { AL1: makeSection('31208', []) }) },
    TERM
  );
  return oscar.findSection('31208') as Section;
};
const isOpen = ([[seats]]: Seating): boolean | null =>
  typeof seats === 'number' ? seats === 1 : null;

describe('checking if a section is open', () => {
  let get: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    get = jest.spyOn(axios, 'get');
    get.mockResolvedValue({ data: { status: 'open', availability: 'Open' } });
  });
  afterEach(() => jest.useRealTimers());

  it('asks for the right section', async () => {
    expect(isOpen(await makeAl1().fetchSeating(TERM))).toBe(true);
    const [[address] = []] = get.mock.calls as [string][];
    const { pathname, searchParams } = new URL(String(address));
    expect(pathname).toMatch(/\/classSection$/);
    expect(Object.fromEntries(searchParams)).toEqual({
      term: TERM,
      subject: 'CS',
      courseNumber: '225',
      crn: '31208',
    });
  });

  it('asks again after 5 minutes', async () => {
    const section = makeAl1();
    await section.fetchSeating(TERM);
    get.mockResolvedValue({
      data: { status: 'closed', availability: 'Closed' },
    });
    jest.advanceTimersByTime(4 * MINUTE);
    expect(isOpen(await section.fetchSeating(TERM))).toBe(true);
    expect(get).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(MINUTE);
    expect(isOpen(await section.fetchSeating(TERM))).toBe(false);
  });

  it('never says open or closed if it could not find out', async () => {
    disableLogging();
    get.mockRejectedValue(new Error('Network Error'));
    expect(isOpen(await makeAl1().fetchSeating(TERM))).toBeNull();
  });
});
