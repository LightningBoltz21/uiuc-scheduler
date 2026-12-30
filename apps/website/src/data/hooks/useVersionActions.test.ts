import { renderHook } from '@testing-library/react';
import produce, { castDraft } from 'immer';

import { defaultSchedule, TermScheduleData } from '../types';
import useVersionActions from './useVersionActions';

const makeVersion = (day: number): TermScheduleData['versions'][string] => ({
  name: `Schedule ${day}`,
  friends: {},
  createdAt: `2026-12-0${day}T00:00:00.000Z`,
  schedule: castDraft(defaultSchedule),
});

/** Deletes the open schedule, and returns the one that is opened instead */
function deleteOpen(id: string): string | undefined {
  // The last one was made in a browser, before signing in to an account
  // that already had the others
  const versions = {
    first: makeVersion(1),
    third: makeVersion(3),
    second: makeVersion(2),
  };
  let data: TermScheduleData = { versions };
  const setVersion = jest.fn<void, [string]>();
  const { result } = renderHook(() =>
    useVersionActions({
      updateTermScheduleData: (applyDraft): void => {
        data = produce(data, (draft) => castDraft(applyDraft(draft)));
      },
      setVersion,
      currentVersion: id,
    })
  );
  result.current.deleteVersion(id);
  expect(Object.keys(data.versions)).toEqual(
    Object.keys(versions).filter((other) => other !== id)
  );
  expect(setVersion).toHaveBeenCalledTimes(1);
  return setVersion.mock.calls[0]?.[0];
}

it.each([
  ['third', 'second'],
  ['second', 'first'],
  ['first', 'second'],
])('after deleting the %s schedule, the %s one is open', (id, next) => {
  expect(deleteOpen(id)).toBe(next);
});
