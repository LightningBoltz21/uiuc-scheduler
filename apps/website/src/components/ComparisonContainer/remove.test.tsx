import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import produce, { Draft } from 'immer';
import axios from 'axios';

import ComparisonContainer from '.';
import {
  AccountContext,
  FriendContext,
  FriendContextValue,
  ScheduleContext,
  ScheduleContextValue,
  SignedIn,
} from '../../contexts';
import { defaultSchedule, Schedule } from '../../data/types';
import { disableLogging } from '../../utils/tests';

// This loads the sign-in library and isn't used here
jest.mock('../InvitationModal', () => (): null => null);
// Working out where the tooltips go takes most of the time in tests, where
// nothing has a position. On a busy computer, it took too long.
jest.mock('react-tooltip', () => ({ Tooltip: (): null => null }));

const account = {
  type: 'signedIn',
  id: 'me',
  getToken: () => Promise.resolve('token'),
} as SignedIn;

const friends = [
  {
    friends: {
      alma: {
        name: 'Alma',
        email: 'alma@example.com',
        versions: {
          plan1: { name: 'First plan', schedule: defaultSchedule },
          plan2: { name: 'Second plan', schedule: defaultSchedule },
        },
      },
    },
  },
  {},
] as unknown as FriendContextValue;

let addCourse: () => void;
let colorMap: Schedule['colorMap'];

function TestPanel(): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [schedule, setSchedule] = useState<Schedule>({
    ...(defaultSchedule as Schedule),
    colorMap: { mine: '#111111', alma: '#222222', plan1: '#333333' },
  });
  colorMap = schedule.colorMap;
  const value = useMemo<ScheduleContextValue>(() => {
    const patchSchedule = (patch: Partial<Schedule>): void =>
      setSchedule((current) => ({ ...current, ...patch }));
    addCourse = (): void =>
      patchSchedule({
        colorMap: { ...schedule.colorMap, 'CS 225': '#444444' },
      });
    return [
      {
        ...state,
        ...schedule,
        currentVersion: 'mine',
        allVersionNames: [{ id: 'mine', name: 'Primary' }],
      },
      {
        ...setters,
        patchSchedule,
        updateSchedule: (applyDraft): void =>
          setSchedule((current) =>
            produce(current, applyDraft as (draft: Draft<Schedule>) => void)
          ),
      },
    ];
  }, [state, setters, schedule]);
  return (
    <AccountContext.Provider value={account}>
      <ScheduleContext.Provider value={value}>
        <FriendContext.Provider value={friends}>
          <ComparisonContainer
            handleCompareSchedules={(): void => undefined}
            pinnedSchedules={['plan1', 'plan2']}
            shareBackRemount={0}
          />
        </FriendContext.Provider>
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
}

const getRow = (name: string): Element =>
  screen.getByText(name).closest('.checkbox-container') as Element;

/** Removes "First plan" from view, and waits for the server's answer */
async function removeFirstPlan(answer: () => Promise<unknown>): Promise<void> {
  let send = (): void => undefined;
  jest.spyOn(axios, 'post').mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        send = (): void => {
          answer().then(resolve, reject);
        };
      })
  );
  render(<TestPanel />);
  fireEvent.mouseEnter(getRow('First plan'));
  const buttons = getRow('First plan').querySelectorAll('.Button');
  fireEvent.click(buttons[buttons.length - 1] as Element);
  await act(async () => {
    fireEvent.click(screen.getByText('Remove', { selector: 'button' }));
    await Promise.resolve();
  });
  // Something else changes while waiting for the server
  act(() => addCourse());
  await act(async () => {
    send();
    await Promise.resolve();
  });
}

describe('removing a schedule from view', () => {
  it('says so if it fails', async () => {
    disableLogging();
    await removeFirstPlan(() => Promise.reject(new Error('Network Error')));
    screen.getByText(/Could not remove/);
  });

  it('keeps the other schedules and changes', async () => {
    await removeFirstPlan(() => Promise.resolve({}));
    expect(screen.queryByText(/Could not remove/)).toBeNull();
    const isChecked = (name: string): boolean =>
      getRow(name).querySelector('.checked') !== null;
    expect([isChecked('First plan'), isChecked('Second plan')]).toEqual([
      false,
      true,
    ]);
    expect(colorMap['CS 225']).toBe('#444444');
  });
});
