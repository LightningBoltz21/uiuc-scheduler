import isEqual from 'lodash/isEqual';

type Fields = Record<string, unknown>;

/** A part of a document that changed, like `['terms', '202702']` */
export type Change = { path: string[] } & (
  | { type: 'set'; value: unknown }
  | { type: 'delete' }
  // Items at the end of a list, and items from anywhere in a list
  | { type: 'add' | 'remove'; items: string[] }
);

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

function getListChange(
  before: string[],
  after: string[]
): { type: 'add' | 'remove'; items: string[] } | null {
  const added = Array.from(new Set(after)).filter((x) => !before.includes(x));
  if (added.length > 0 && isEqual(after, [...before, ...added])) {
    return { type: 'add', items: added };
  }
  const isKept = (item: string): boolean => after.includes(item);
  if (before.length > 0 && isEqual(after, before.filter(isKept))) {
    return { type: 'remove', items: before.filter((item) => !isKept(item)) };
  }
  return null;
}

/**
 * Lists the smallest parts of a document that an edit changed, so that saving
 * them doesn't touch the parts that another device may have changed meanwhile.
 */
export default function getChanges(
  before: object,
  after: object,
  parentPath: string[] = []
): Change[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Array.from(keys).flatMap<Change>((key) => {
    const path = [...parentPath, key];
    const oldValue = (before as Fields)[key];
    const value = (after as Fields)[key];
    if (isEqual(oldValue, value)) return [];
    if (value === undefined) return [{ path, type: 'delete' }];
    if (isFields(oldValue) && isFields(value)) {
      return getChanges(oldValue, value, path);
    }
    if (isStringList(oldValue) && isStringList(value)) {
      const listChange = getListChange(oldValue, value);
      if (listChange !== null) return [{ path, ...listChange }];
    }
    return [{ path, type: 'set', value }];
  });
}
