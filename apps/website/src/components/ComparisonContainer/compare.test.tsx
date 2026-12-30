import React, { useContext, useMemo, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';

import ComparisonContainer from '.';
import { Calendar } from '..';
import {
  AccountContext,
  FriendContext,
  FriendContextValue,
  ScheduleContext,
  ScheduleContextValue,
  SignedIn,
} from '../../contexts';
import { defaultSchedule, Schedule, ScheduleVersion } from '../../data/types';
import {
  ELEVEN_AM,
  makeCourse,
  makeMeeting,
  makeOscar,
  makeSection,
  NINE_AM,
  TEN_AM,
} from '../../utils/testOscar';

// Compares schedules in the panel, and looks at the calendar next to it

// This loads the sign-in library and isn't used here
jest.mock('../InvitationModal', () => (): null => null);
// Working out where they go takes most of the time in tests
type TooltipProps = { isOpen?: boolean; children?: React.ReactNode };
jest.mock('react-tooltip', () => ({
  Tooltip: ({ isOpen, children }: TooltipProps): React.ReactElement | null =>
    isOpen ? <div>{children}</div> : null,
}));

const oscar = makeOscar({
  'CS 225': makeCourse('Data Structures', {
    A: makeSection('10001', [makeMeeting(NINE_AM, 'M')]),
  }),
  'MATH 257': makeCourse('Linear Algebra', {
    B: makeSection('20001', [makeMeeting(TEN_AM, 'M')]),
  }),
  'RHET 105': makeCourse('Writing', {
    C: makeSection('30001', [makeMeeting(ELEVEN_AM, 'M')]),
  }),
});
const makeVersion = (
  name: string,
  crn: string,
  eventName: string
): ScheduleVersion => ({
  name,
  createdAt: '2026-12-01T00:00:00.000Z',
  friends: {},
  schedule: {
    ...(defaultSchedule as Schedule),
    pinnedCrns: [crn],
    events: [
      {
        id: `event-${crn}`,
        name: eventName,
        period: { start: 15 * 60, end: 16 * 60 },
        days: ['F'],
      },
    ],
  },
});
const versions = {
  mine: makeVersion('My plan', '10001', 'Work'),
  backup: makeVersion('My backup', '10001', 'Work'),
};
const renameVersion = jest.fn();
const deleteVersion = jest.fn();
const renameFriend = jest.fn();
const friends = [
  {
    friends: {
      alma: {
        name: 'Alma',
        email: 'alma@example.com',
        versions: {
          alma1: makeVersion('First plan', '20001', 'Choir'),
          alma2: makeVersion('Second plan', '30001', 'Yoga'),
        },
      },
    },
  },
  { renameFriend },
] as unknown as FriendContextValue;
const account = {
  type: 'signedIn',
  id: 'me',
  getToken: () => Promise.resolve('my token'),
} as SignedIn;

function Page({ shared }: { shared: string[] }): React.ReactElement {
  const [state, setters] = useContext(ScheduleContext);
  const [colorMap, setColorMap] = useState<Record<string, string>>({});
  const [pinned, setPinned] = useState(['mine', 'alma1']);
  const [overlay, setOverlay] = useState<string[]>([]);
  const value = useMemo<ScheduleContextValue>(
    () => [
      {
        ...state,
        ...versions.mine.schedule,
        colorMap,
        oscar,
        term: '202708',
        currentVersion: 'mine',
        versions,
        allVersionNames: [
          { id: 'mine', name: 'My plan' },
          { id: 'backup', name: 'My backup' },
        ],
        // Which of my schedules Alma can see
        allFriends: Object.fromEntries(
          shared.map((id) => [
            id,
            { alma: { email: 'alma@example.com', status: 'Accepted' } },
          ])
        ),
      },
      {
        ...setters,
        patchSchedule: (patch): void => setColorMap(patch.colorMap ?? colorMap),
        updateSchedule: (): void => undefined,
        renameVersion,
        deleteVersion,
      },
    ],
    [state, setters, colorMap, shared]
  );
  return (
    <AccountContext.Provider value={account}>
      <ScheduleContext.Provider value={value}>
        <FriendContext.Provider value={friends}>
          <ComparisonContainer
            handleCompareSchedules={(_, nextPinned, __, ___, next): void => {
              if (nextPinned) setPinned(nextPinned);
              if (next) setOverlay(next);
            }}
            pinnedSchedules={pinned}
            shareBackRemount={0}
          />
          <Calendar
            overlayCrns={[]}
            compare
            pinnedFriendSchedules={pinned}
            pinSelf
            overlayFriendSchedules={overlay}
          />
        </FriendContext.Provider>
      </ScheduleContext.Provider>
    </AccountContext.Provider>
  );
}

/** What is on the calendar, without the times and rooms */
const getBlocks = (): (string | undefined)[] =>
  Array.from(document.querySelectorAll('.Calendar .meeting .ids'))
    .map((block) => block.textContent?.replace(/\s+/g, ' ').trim())
    .sort();
const getRow = (name: string): Element =>
  screen.getByText(name).closest('.schedule-row') as Element;
/** Uses a button of a row, like "Edit" or "Remove" */
function clickButton(name: string, button: string): void {
  const row = getRow(name).querySelector('.checkbox-container') as Element;
  fireEvent.mouseEnter(row);
  const selector = [button, `${button}: ${name}`]
    .map((label) => `[aria-label="${label}"]`)
    .join();
  fireEvent.click(row.querySelector(selector) as Element);
}
/** What it asks before it removes something */
let asked: string | null | undefined;
/** Removes a row, and returns what was sent to the server */
async function remove(name: string): Promise<unknown[]> {
  const post = jest.spyOn(axios, 'post').mockResolvedValue({});
  clickButton(name, 'Remove');
  const dialog = document.querySelector('.shared-schedule-modal h2');
  asked = dialog?.parentElement?.textContent;
  await act(async () => {
    fireEvent.click(screen.getByText('Remove', { selector: 'button' }));
    await Promise.resolve();
  });
  return post.mock.calls.map(([address, body]) => {
    expect(address).toMatch(/\/deleteSharedSchedule$/);
    return JSON.parse(String(body).replace('data=', '')) as unknown;
  });
}

const MINE = ['CS 225 A', 'Work'];
const ALMA1 = ['Choir', 'MATH 257 B'];
const ALMA2 = ['RHET 105 C', 'Yoga'];

describe('comparing schedules', () => {
  it('shows the classes and events of the checked ones', () => {
    render(<Page shared={[]} />);
    expect(getBlocks()).toEqual([...MINE, ...ALMA1].sort());

    fireEvent.click(screen.getByText('Second plan'));
    expect(getBlocks()).toEqual([...MINE, ...ALMA1, ...ALMA2].sort());
    fireEvent.click(screen.getByText('My plan'));
    expect(getBlocks()).toEqual([...ALMA1, ...ALMA2].sort());
  });

  it('shows another one while the mouse is over it', () => {
    render(<Page shared={[]} />);
    fireEvent.mouseEnter(getRow('Second plan'));
    expect(getBlocks()).toEqual([...MINE, ...ALMA1, ...ALMA2].sort());
    fireEvent.mouseLeave(getRow('Second plan'));
    expect(getBlocks()).toEqual([...MINE, ...ALMA1].sort());
  });

  it('says whose class it is', () => {
    render(<Page shared={[]} />);
    const block = Array.from(
      document.querySelectorAll('.Calendar .meeting')
    ).find(({ textContent }) => textContent?.includes('MATH'));
    fireEvent.click(block as Element);
    const rows = Array.from(document.querySelectorAll('.popover tr'));
    const details = rows.map((row) => row.textContent);
    expect(details).toContain('OwnerAlma');
    expect(details).toContain('ScheduleFirst plan');
  });

  it('can stop showing one that a friend shared', async () => {
    render(<Page shared={[]} />);
    expect(await remove('Second plan')).toEqual([
      {
        IDToken: 'my token',
        peerUserId: 'alma',
        term: '202708',
        versions: ['alma2'],
        // Alma's, and not one that I shared with her
        owner: false,
      },
    ]);
    expect(asked).toMatch(/^Remove Schedule.*Schedule: Second plan/);
    expect(asked).toContain('Owner: Alma');
  });

  it('can stop showing everything of a friend', async () => {
    render(<Page shared={[]} />);
    expect(await remove('Alma')).toMatchObject([
      { peerUserId: 'alma', versions: ['alma1', 'alma2'], owner: false },
    ]);
    expect(asked).toMatch(/^Remove User.*User: Alma/);
    expect(deleteVersion).not.toHaveBeenCalled();
  });

  it('can delete one of your own', async () => {
    render(<Page shared={[]} />);
    expect(await remove('My backup')).toEqual([]);
    expect(deleteVersion.mock.calls).toEqual([['backup']]);
    expect(asked).toMatch(/^Delete confirmation.*“My backup”\?$/);
  });

  it.each([
    ['My backup', renameVersion, 'backup'],
    ['Alma', renameFriend, 'alma'],
  ])('can rename "%s"', (name, rename, id) => {
    render(<Page shared={[]} />);
    clickButton(name, 'Edit');
    const input = screen.getByPlaceholderText(name);
    fireEvent.change(input, { target: { value: ' New name ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(rename.mock.calls).toEqual([[id, 'New name']]);

    // Clicking somewhere else keeps the new name too
    clickButton(name, 'Edit');
    const again = screen.getByPlaceholderText(name);
    fireEvent.change(again, { target: { value: 'Newer name' } });
    fireEvent.blur(again);
    expect(rename.mock.calls[1]).toEqual([id, 'Newer name']);
    expect(screen.queryByPlaceholderText(name)).toBeNull();
  });

  it('can change the color of one', () => {
    render(<Page shared={[]} />);
    const getColor = (): string | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('.Calendar .meeting'))
        .find(({ textContent }) => textContent?.includes('MATH'))
        ?.style.getPropertyValue('--meeting-color');
    const before = getColor();
    clickButton('First plan', 'Edit Color');
    // Any other color than the one that it has already
    const other = document.querySelector('.palette .color:not(.frame)');
    fireEvent.click((other?.querySelector('input') ?? other) as Element);
    expect(getColor()).toMatch(/^#/);
    expect(getColor()).not.toBe(before);
  });

  it('only asks to share back what a friend cannot see yet', () => {
    const question = /like to share yours back/;
    const { unmount } = render(<Page shared={['mine']} />);
    expect(screen.queryByText(question)).not.toBeNull();
    unmount();
    render(<Page shared={['mine', 'backup']} />);
    expect(screen.queryByText(question)).toBeNull();
  });
});
