import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { renderHook, waitFor } from '@testing-library/react';
import axios from 'axios';

import { CrawlerSection, CrawlerTermData } from '../types';
import { exponentialBackoff } from '../utils/misc';
import {
  makeCourse,
  makeMeeting,
  makeSection,
  makeTermData,
  NINE_AM,
} from '../utils/testOscar';
import { asMockFunction, disableLogging } from '../utils/tests';
import Oscar from './beans/Oscar';
import useDownloadTerms from './hooks/useDownloadTerms';

// Checks the course data on its way from the crawler to the page

jest.mock('../utils/misc', () => ({
  ...jest.requireActual<Record<string, unknown>>('../utils/misc'),
  exponentialBackoff: jest.fn(),
}));

const section = (crn: string): CrawlerSection =>
  makeSection(crn, [makeMeeting(NINE_AM, 'MWF')]);

describe('preparing the course data for the website', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'course-data-'));
  afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));
  const read = (file: string): string =>
    fs.readFileSync(path.join(folder, file), 'utf-8');

  it('shrinks each term and adds the sample courses', () => {
    const data = makeTermData({
      'CS 225': makeCourse('Data Structures', { A: section('10001') }),
      'CS 591': makeCourse('Seminar', { B: section('10002') }),
    });
    Object.values(data.courses).forEach((course) => {
      course[3] = 'A long description that the website never shows.';
    });
    const index = '{\n  "terms": [{ "term": "202702", "name": "Spring" }]\n}';
    fs.writeFileSync(path.join(folder, 'index.json'), index);
    fs.writeFileSync(
      path.join(folder, '202702.json'),
      JSON.stringify(data, null, 2)
    );

    // Like the deploy workflow does it
    execFileSync(process.execPath, ['scripts/slimCourseData.js', folder]);

    expect(fs.readdirSync(folder).sort()).toEqual([
      '202702.json',
      '202702.sample.json',
      'index.json',
    ]);
    expect(read('index.json')).toBe(index);
    expect(read('202702.json')).not.toMatch(/description|\n/);
    const getCourses = (file: string): string[] =>
      Object.keys((JSON.parse(read(file)) as CrawlerTermData).courses);
    expect(getCourses('202702.json')).toEqual(['CS 225', 'CS 591']);
    expect(getCourses('202702.sample.json')).toEqual(['CS 225']);
  });
});

describe('broken course data', () => {
  beforeEach(disableLogging);

  it('only hides the section that is broken', () => {
    const broken = ['10002', null, 3, 0, 0, [], 0] as unknown;
    const oscar = new Oscar(
      makeTermData({
        'CS 225': makeCourse('Data Structures', {
          A: section('10001'),
          B: broken as CrawlerSection,
          C: section('10003'),
        }),
        'MATH 257': makeCourse('Linear Algebra', { D: section('20001') }),
      }),
      '202702'
    );
    expect(
      oscar.courses.map(({ id, sections }) => [
        id,
        ...sections.map(({ crn }) => crn),
      ])
    ).toEqual([
      ['CS 225', '10001', '10003'],
      ['MATH 257', '20001'],
    ]);
  });

  it('waits for a list of terms that has some', async () => {
    const spring = { term: '202702', name: 'Spring 2027' };
    asMockFunction(exponentialBackoff).mockResolvedValue(undefined);
    jest
      .spyOn(axios, 'get')
      .mockResolvedValueOnce({ data: { terms: [] } })
      .mockResolvedValue({ data: { terms: [spring] } });
    const shown: unknown[] = [];
    renderHook(() => {
      const state = useDownloadTerms();
      if (state.type === 'loaded') shown.push(state.result);
    });
    await waitFor(() => expect(shown).toHaveLength(1));
    // The page can't handle an empty list
    expect(shown).toEqual([[spring]]);
  });
});
