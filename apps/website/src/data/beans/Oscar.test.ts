import {
  DISCUSSION,
  ELEVEN_AM,
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TEN_AM,
} from '../../utils/testOscar';
import { CrawlerCourse } from '../../types';

// Shaped like CS 233: every lecture shares its time slot with every discussion
function makeOverlappingCourse(): CrawlerCourse {
  return makeCourse('Overlapping Lecture And Discussion', {
    AL1: makeSection('10001', [makeMeeting(NINE_AM, 'TR')]),
    AL2: makeSection('10002', [makeMeeting(NINE_AM, 'TR')]),
    BL1: makeSection('10003', [makeMeeting(NINE_AM, 'TR')], DISCUSSION),
    BL2: makeSection('10004', [makeMeeting(NINE_AM, 'TR')], DISCUSSION),
  });
}

function makeOtherCourse(): CrawlerCourse {
  return makeCourse('Other Course', {
    A: makeSection('20001', [makeMeeting(NINE_AM, 'TR')]),
    B: makeSection('20002', [makeMeeting(TEN_AM, 'MWF')]),
    C: makeSection('20003', [makeMeeting(ELEVEN_AM, 'MWF')]),
  });
}

describe('Oscar.getBestCombinations', () => {
  it('pairs a lecture with a discussion in the same time slot', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const { crnsList } = oscar.getBestCombinations(
      ['AAA 101'],
      [],
      [],
      [],
      0,
      10
    );
    expect(crnsList).toEqual([
      ['10001', '10003'],
      ['10001', '10004'],
      ['10002', '10003'],
      ['10002', '10004'],
    ]);
  });

  it('keeps one result after every section of a combination is pinned', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const { crnsList } = oscar.getBestCombinations(
      ['AAA 101'],
      ['10001', '10003'],
      [],
      [],
      0,
      10
    );
    expect(crnsList).toEqual([[]]);
  });

  it('still offers lectures when only the overlapping discussion is pinned', () => {
    const oscar = makeOscar({ 'AAA 101': makeOverlappingCourse() });
    const { crnsList } = oscar.getBestCombinations(
      ['AAA 101'],
      ['10003'],
      [],
      [],
      0,
      10
    );
    expect(crnsList).toEqual([['10001'], ['10002']]);
  });

  it('still fills in other courses around pinned overlapping sections', () => {
    const oscar = makeOscar({
      'AAA 101': makeOverlappingCourse(),
      'BBB 101': makeOtherCourse(),
    });
    const { crnsList } = oscar.getBestCombinations(
      ['AAA 101', 'BBB 101'],
      ['10001', '10003'],
      [],
      [],
      0,
      10
    );
    // 20001 meets at the same time as the pinned sections, so it is left out
    expect(crnsList).toEqual([['20002'], ['20003']]);
  });
});
