import isEqual from 'lodash/isEqual';

import getChanges, { Change } from './getChanges';

type Fields = Record<string, unknown>;

/** Does what Firestore does with the changes */
function applyChanges(doc: unknown, changes: Change[]): Fields {
  const result = JSON.parse(JSON.stringify(doc)) as Fields;
  changes.forEach((change) => {
    const parents = change.path.slice(0, -1);
    const key = change.path[change.path.length - 1] ?? '';
    const parent = parents.reduce<Fields>((fields, name) => {
      if (fields[name] === undefined) fields[name] = {};
      return fields[name] as Fields;
    }, result);
    const list = (parent[key] ?? []) as string[];
    if (change.type === 'set') parent[key] = change.value;
    else if (change.type === 'delete') delete parent[key];
    else if (change.type === 'add') {
      parent[key] = [...list, ...change.items.filter((x) => !list.includes(x))];
    } else parent[key] = list.filter((x) => !change.items.includes(x));
  });
  return result;
}

const schedule = {
  desiredCourses: ['CS 225', 'MATH 241'],
  pinnedCrns: ['10001', '10002'],
  events: [{ id: '1', name: 'Work', days: ['M'] }],
  colorMap: { 'CS 225': '#111111', 'MATH 241': '#222222' },
};

describe('getChanges', () => {
  it('finds nothing if nothing changed', () => {
    expect(getChanges(schedule, applyChanges(schedule, []))).toEqual([]);
  });

  it('lists only the fields that changed', () => {
    const before = { terms: { 202702: { mine: schedule, copy: schedule } } };
    const after = {
      terms: {
        202702: {
          mine: {
            ...schedule,
            desiredCourses: ['CS 225', 'MATH 241', 'ECON 102'],
            colorMap: { ...schedule.colorMap, 'ECON 102': '#333333' },
          },
          copy: schedule,
        },
      },
    };
    const path = ['terms', '202702', 'mine'];
    expect(getChanges(before, after)).toEqual([
      { path: [...path, 'desiredCourses'], type: 'add', items: ['ECON 102'] },
      {
        path: [...path, 'colorMap', 'ECON 102'],
        type: 'set',
        value: '#333333',
      },
    ]);
  });

  it('keeps what another device changed', () => {
    const phone = {
      ...schedule,
      desiredCourses: ['MATH 241', 'PHYS 211'],
      colorMap: { 'MATH 241': '#222222', 'PHYS 211': '#444444' },
    };
    const laptop = {
      ...schedule,
      desiredCourses: ['CS 225', 'MATH 241', 'ECON 102'],
      pinnedCrns: ['10002'],
    };
    expect(applyChanges(phone, getChanges(schedule, laptop))).toEqual({
      ...phone,
      desiredCourses: ['MATH 241', 'PHYS 211', 'ECON 102'],
      pinnedCrns: ['10002'],
    });
  });

  it('adds the first schedule of a term next to those from elsewhere', () => {
    const phone = { terms: { 202608: { versions: { theirs: schedule } } } };
    const laptop = { terms: { 202608: { versions: { mine: { schedule } } } } };
    expect(applyChanges(phone, getChanges({ terms: {} }, laptop))).toEqual({
      terms: { 202608: { versions: { theirs: schedule, mine: { schedule } } } },
    });
  });

  it('always leads to the same document as the edit', () => {
    let seed = 1;
    const random = (max: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    };
    const makeRandom = (depth: number): unknown => {
      const size = random(4);
      const items = Array.from({ length: size }, () => random(5));
      switch (random(depth > 0 ? 5 : 3)) {
        case 0:
          return items.map(String);
        case 1:
          return `text ${random(3)}`;
        case 2:
          return items.map((id) => ({ id }));
        default:
          return Object.fromEntries(
            items.map((key) => [`key ${key}`, makeRandom(depth - 1)])
          );
      }
    };
    for (let i = 0; i < 5000; i++) {
      const before = { a: makeRandom(3), b: makeRandom(3) };
      const after = { a: makeRandom(3), b: makeRandom(3) };
      const result = applyChanges(before, getChanges(before, after));
      if (!isEqual(result, after)) expect(result).toEqual(after);
    }
  });
});
