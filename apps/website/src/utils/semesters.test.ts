import { getSemesterName, isTerm } from './semesters';

describe('isTerm', () => {
  // At least one term for each month that Course Explorer uses
  it('returns true with real terms', () => {
    const pastTerms = [
      '202108',
      '202105',
      '202102',
      '199908',
      '199903',
      '199901',
      '199609',
      '199606',
    ];
    pastTerms.forEach((term) => expect(isTerm(term)).toEqual(true));
  });

  // Tests that an assortment of non-term strings don't get considered terms
  it('returns false with non-terms', () => {
    const nonTerms = [
      'undefined',
      '',
      'term',
      'terms',
      'visited-notice',
      '341423',
      '123566',
      '000000',
      '0',
      '20201',
      '2020110',
    ];
    nonTerms.forEach((term) => expect(isTerm(term)).toEqual(false));
  });
});

describe('getSemesterName', () => {
  // At least one term for each month that Course Explorer uses
  it('converts real terms to expected values', () => {
    const expectedValues = {
      '199606': 'Summer 1996',
      '199609': 'Fall 1996',
      '199901': 'Winter 1999',
      '199903': 'Spring 1999',
      '199908': 'Fall 1999',
      '202102': 'Spring 2021',
      '202105': 'Summer 2021',
      '202108': 'Fall 2021',
      '202112': 'Winter 2021',
      '202212': 'Winter 2022',
      '202312': 'Winter 2023',
      '202412': 'Winter 2024',
      '202512': 'Winter 2025',
    };

    Object.entries(expectedValues).forEach(([term, semesterName]) =>
      expect(getSemesterName(term)).toEqual(semesterName)
    );
  });

  // Tests that an assortment of non-term strings
  // get turned into a fallback "semester name"
  it('converts non-terms to "Unknown"', () => {
    const nonTerms = [
      'undefined',
      '',
      'term',
      'terms',
      'visited-notice',
      '341423',
      '123566',
      '000000',
      '0',
      '20201',
      '2020110',
    ];
    nonTerms.forEach((term) =>
      expect(getSemesterName(term)).toEqual('Unknown')
    );
  });
});
