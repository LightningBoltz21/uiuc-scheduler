import React, { useContext, useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, render, screen } from '@testing-library/react';
import axios from 'axios';

import InvitationAcceptModal from './InvitationAcceptModal';
import AppDataLoader from '../AppDataLoader';
import { ScheduleContext } from '../../contexts';
import { sleep } from '../../utils/misc';
import { asMockFunction } from '../../utils/tests';
import { makeCourse, makeTermData } from '../../utils/testOscar';

jest.mock('axios');
// These load the sign-in library and aren't used here
jest.mock('../LoginModal', () => (): null => null);
jest.mock('../InvitationModal', () => (): null => null);
// The real skeleton includes the whole header and the map library
jest.mock('../App/content', () => ({
  AppSkeleton: (): React.ReactElement => <div>skeleton</div>,
  SkeletonContent: (): null => null,
}));

const TERMS = [
  { term: '202702', name: 'Spring 2027' },
  { term: '202608', name: 'Fall 2026' },
];

let starts = 0;
function Page(): React.ReactElement {
  const [{ term }] = useContext(ScheduleContext);
  useEffect(() => {
    starts += 1;
    // Otherwise the test would never end
    if (starts > 20) throw new Error('The app keeps starting over');
  }, []);
  return (
    <>
      <p>Showing {term}</p>
      <InvitationAcceptModal
        onClose={(): void => undefined}
        setShareBackRemount={(): void => undefined}
      />
    </>
  );
}

async function openResult(term: string): Promise<void> {
  const address = `/?inviteId=1&status=success&email=a@example.com&term=${term}`;
  render(
    <MemoryRouter initialEntries={[address]}>
      <AppDataLoader>
        <Page />
      </AppDataLoader>
    </MemoryRouter>
  );
  // Long enough to start over many times
  await act(() => sleep({ amount_ms: 200 }));
}

describe('the result of an invite', () => {
  beforeEach(() => {
    window.localStorage.clear();
    starts = 0;
    // eslint-disable-next-line jest/unbound-method
    asMockFunction(axios.get).mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith('/index.json')
          ? { terms: TERMS }
          : makeTermData({ 'CS 225': makeCourse('A', {}) }),
      })
    );
  });

  it('switches to the term of the invite', async () => {
    await openResult('202608');
    screen.getByText('Showing 202608');
  });

  it('keeps the current term if the invite is for one that is gone', async () => {
    await openResult('202508');
    screen.getByText('Showing 202702');
    screen.getByText(/You have successfully added a new schedule/);
    expect(starts).toBe(1);
  });
});
