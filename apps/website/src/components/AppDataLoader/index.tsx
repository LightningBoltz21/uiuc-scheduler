import produce, { Immutable, Draft, original, castDraft } from 'immer';
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';

import {
  TermsContext,
  ScheduleContext,
  ScheduleContextValue,
  FriendContext,
  FriendContextValue,
  FriendsStatus,
  FriendsStatusContext,
} from '../../contexts';
import {
  AccountContext,
  AccountContextValue,
  IsViewOnlyContext,
  SignedIn,
} from '../../contexts/account';
import { Oscar } from '../../data/beans';
import { COURSES } from '../../constants';
import useAccount from '../../data/hooks/useAccount';
import useCloudSchedules from '../../data/hooks/useCloudSchedules';
import useDownloadOscarData from '../../data/hooks/useDownloadOscarData';
import useDownloadSampleOscar from '../../data/hooks/useDownloadSampleOscar';
import useDownloadTerms from '../../data/hooks/useDownloadTerms';
import useEnsureValidTerm from '../../data/hooks/useEnsureValidTerm';
import useExtractFriendInfo from '../../data/hooks/useExtractFriendInfo';
import useExtractFriendTermData from '../../data/hooks/useExtractFriendTermData';
import useExtractScheduleVersion from '../../data/hooks/useExtractScheduleVersion';
import useExtractTermScheduleData from '../../data/hooks/useExtractTermScheduleData';
import useImmerUpdater, { Updater } from '../../data/hooks/useImmerUpdater';
import useLoadFirestore from '../../data/hooks/useLoadFirestore';
import useMigrateScheduleData from '../../data/hooks/useMigrateScheduleData';
import useRawFriendDataFromFirebase from '../../data/hooks/useRawFriendDataFromFirebase';
import useRawFriendScheduleDataFromFirebaseFunction from '../../data/hooks/useRawFriendScheduleDataFromFirebaseFunction';
import useRawScheduleDataFromStorage from '../../data/hooks/useRawScheduleDataFromStorage';
import useSeedSampleSchedule from '../../data/hooks/useSeedSampleSchedule';
import useUIStateFromStorage from '../../data/hooks/useUIStateFromStorage';
import useVersionActions from '../../data/hooks/useVersionActions';
import {
  Schedule,
  defaultSchedule,
  TermScheduleData,
  ScheduleVersion,
  ScheduleData,
  FriendData,
  FriendTermData,
  FriendInfo,
  FriendScheduleData,
  FriendShareData,
  defaultFriendScheduleData,
} from '../../data/types';
import { lexicographicCompare } from '../../utils/misc';
import Stage, { showSkeleton, StageSkeletonProps, WhenLoaded } from './Stage';
import { softError, ErrorWithFields } from '../../log';
import { LoadingState, Term } from '../../types';

export type DataLoaderProps = {
  children: React.ReactNode;
};

/**
 * Loads everything the app needs, and provides it through the contexts
 * before rendering its `children`.
 * It's a chain of stages, where each one only starts once the one before it
 * has a result. Until then, a stage shows the app's header and footer around
 * a loading or error message.
 */
export default function DataLoader({
  children,
}: DataLoaderProps): React.ReactElement {
  // The term and version in the UI state may not exist (any more).
  // `useEnsureValidTerm` and `useExtractScheduleVersion` take care of that.
  const uiState = useUIStateFromStorage();
  const { setTerm, setVersion } = uiState;

  return (
    <Stage
      use={useDownloadTerms}
      args={[]}
      renderPending={showSkeleton('the list of terms')}
    >
      {(terms): React.ReactElement => (
        <Stage
          use={useEnsureValidTerm}
          args={[{ terms, setTerm, currentTermRaw: uiState.currentTerm }]}
          renderPending={showSkeleton('the current term')}
        >
          {({ currentTerm }): React.ReactElement => (
            <TermDataLoader
              terms={terms}
              currentTerm={currentTerm}
              setTerm={setTerm}
              currentVersionRaw={uiState.currentVersion}
              setVersion={setVersion}
            >
              {children}
            </TermDataLoader>
          )}
        </Stage>
      )}
    </Stage>
  );
}

// Private sub-components

type TermDataLoaderProps = {
  terms: Term[];
  currentTerm: string;
  setTerm: (next: string) => void;
  currentVersionRaw: string;
  setVersion: (next: string) => void;
  children: React.ReactNode;
};

/**
 * Loads the account, the user's schedules and the course data for a term
 */
function TermDataLoader({
  terms,
  currentTerm,
  setTerm,
  currentVersionRaw,
  setVersion,
  children,
}: TermDataLoaderProps): React.ReactElement {
  // This is the largest download in the app and only depends on the term,
  // so it runs next to the stages below instead of waiting for them
  const wholeOscarState = useDownloadOscarData(currentTerm);
  const sampleOscar = useDownloadSampleOscar(currentTerm);
  // Lets the user switch terms even while the rest of the app is loading
  const termsState = { terms, onChangeTerm: setTerm, currentTerm };

  return (
    <Stage
      use={useAccount}
      args={[]}
      renderPending={showSkeleton('your account', { termsState })}
    >
      {(accountState): React.ReactElement => {
        const skeletonProps = { termsState, accountState };
        return (
          <ScheduleDataLoader
            accountState={accountState}
            skeletonProps={skeletonProps}
          >
            {(scheduleData, updateScheduleData): React.ReactElement => (
              <Stage
                use={useExtractTermScheduleData}
                args={[{ currentTerm, scheduleData, updateScheduleData }]}
                renderPending={showSkeleton(
                  'your schedules for this term',
                  skeletonProps
                )}
              >
                {({
                  termScheduleData,
                  updateTermScheduleData,
                }): React.ReactElement => (
                  <GroupLoadFriendScheduleData
                    accountState={accountState}
                    currentTerm={currentTerm}
                  >
                    {(friendScheduleState): React.ReactElement => (
                      <WhenLoaded
                        state={chooseOscar(
                          wholeOscarState,
                          sampleOscar,
                          termScheduleData
                        )}
                        renderPending={showSkeleton(
                          'the courses for this term',
                          skeletonProps
                        )}
                      >
                        {(oscar): React.ReactElement => (
                          <Stage
                            use={useExtractScheduleVersion}
                            args={[
                              {
                                termScheduleData,
                                updateTermScheduleData,
                                currentVersionRaw,
                                setVersion,
                              },
                            ]}
                            renderPending={showSkeleton(
                              'your current schedule',
                              skeletonProps
                            )}
                          >
                            {({
                              currentVersion,
                              scheduleVersion,
                              updateScheduleVersion,
                            }): React.ReactElement => (
                              <Stage
                                use={useSeedSampleSchedule}
                                args={[
                                  {
                                    oscar,
                                    scheduleData,
                                    currentTerm,
                                    currentVersion,
                                    updateScheduleVersion,
                                  },
                                ]}
                                renderPending={showSkeleton(
                                  'the sample courses',
                                  skeletonProps
                                )}
                              >
                                {(): React.ReactElement => (
                                  <ContextProvider
                                    terms={terms}
                                    currentTerm={currentTerm}
                                    setTerm={setTerm}
                                    currentVersion={currentVersion}
                                    setVersion={setVersion}
                                    oscar={oscar}
                                    scheduleVersion={scheduleVersion}
                                    updateScheduleVersion={
                                      updateScheduleVersion
                                    }
                                    termScheduleData={termScheduleData}
                                    updateTermScheduleData={
                                      updateTermScheduleData
                                    }
                                    accountState={accountState}
                                    {...friendScheduleState}
                                  >
                                    {children}
                                  </ContextProvider>
                                )}
                              </Stage>
                            )}
                          </Stage>
                        )}
                      </WhenLoaded>
                    )}
                  </GroupLoadFriendScheduleData>
                )}
              </Stage>
            )}
          </ScheduleDataLoader>
        );
      }}
    </Stage>
  );
}

/**
 * Picks the course data to show the app with: the whole term once it's here,
 * and until then the sample courses, if the user's schedules have no others.
 */
function chooseOscar(
  wholeOscarState: LoadingState<Oscar>,
  sampleOscar: Oscar | null,
  termScheduleData: Immutable<TermScheduleData>
): LoadingState<Oscar> {
  if (wholeOscarState.type === 'loaded' || sampleOscar === null) {
    return wholeOscarState;
  }
  const hasAllCourses = Object.values(termScheduleData.versions).every(
    ({ schedule }) =>
      schedule.desiredCourses.every(
        (courseId) => sampleOscar.findCourse(courseId) !== undefined
      )
  );
  return hasAllCourses
    ? { type: 'loaded', result: sampleOscar }
    : wholeOscarState;
}

type RawScheduleData = Parameters<typeof useMigrateScheduleData>[0];

const ignore = (): void => undefined;

/**
 * `useMigrateScheduleData`, with a function that edits a draft
 */
function useScheduleData(raw: RawScheduleData): LoadingState<{
  scheduleData: Immutable<ScheduleData>;
  updateScheduleData: Updater<ScheduleData>;
}> {
  const state = useMigrateScheduleData(raw);
  const updateScheduleData = useImmerUpdater<ScheduleData>(
    state.type === 'loaded' ? state.result.setScheduleData : ignore
  );
  if (state.type !== 'loaded') return state;
  const { scheduleData } = state.result;
  return { type: 'loaded', result: { scheduleData, updateScheduleData } };
}

type ScheduleDataLoaderProps = {
  accountState: AccountContextValue;
  skeletonProps: StageSkeletonProps;
  children: (
    scheduleData: Immutable<ScheduleData>,
    updateScheduleData: Updater<ScheduleData>
  ) => React.ReactNode;
};

/**
 * Loads all of the user's schedules, from the cloud if they are signed in
 * and from this browser if not
 */
function ScheduleDataLoader({
  accountState,
  skeletonProps,
  children,
}: ScheduleDataLoaderProps): React.ReactElement {
  const renderNext = ({
    rawScheduleData,
    setRawScheduleData,
  }: {
    rawScheduleData: Immutable<RawScheduleData['rawScheduleData']>;
    setRawScheduleData: RawScheduleData['setRawScheduleData'];
  }): React.ReactElement => (
    <Stage
      use={useScheduleData}
      args={[
        { rawScheduleData: castDraft(rawScheduleData), setRawScheduleData },
      ]}
      renderPending={showSkeleton('your saved schedules', skeletonProps)}
    >
      {({ scheduleData, updateScheduleData }): React.ReactNode =>
        children(scheduleData, updateScheduleData)
      }
    </Stage>
  );

  return accountState.type === 'signedIn' ? (
    <Stage
      // Starts over for another account. Otherwise it would show, and save,
      // the previous account's schedules as theirs until the new ones arrive.
      key={`cloud-${accountState.id}`}
      use={useLoadFirestore}
      args={[]}
      renderPending={showSkeleton(
        'your schedules from the cloud',
        skeletonProps
      )}
    >
      {(): React.ReactElement => (
        <Stage
          use={useCloudSchedules}
          args={[accountState]}
          renderPending={showSkeleton(
            'your schedules from the cloud',
            skeletonProps
          )}
        >
          {({ isViewOnly, ...result }): React.ReactElement => (
            <IsViewOnlyContext.Provider value={isViewOnly}>
              {renderNext(result)}
            </IsViewOnlyContext.Provider>
          )}
        </Stage>
      )}
    </Stage>
  ) : (
    <Stage
      key="local"
      use={useRawScheduleDataFromStorage}
      args={[]}
      renderPending={showSkeleton(
        'your schedules from this browser',
        skeletonProps
      )}
    >
      {renderNext}
    </Stage>
  );
}

type FriendScheduleState = {
  friendScheduleData: Immutable<FriendScheduleData>;
  updateFriendTermData: (
    applyDraft: (
      draft: Draft<FriendTermData>
    ) => void | Immutable<FriendTermData>
  ) => void;
  updateFriendInfo: (
    applyDraft: (draft: Draft<FriendInfo>) => void | Immutable<FriendInfo>
  ) => void;
};

type GroupLoadFriendScheduleDataProps = {
  accountState: AccountContextValue;
  currentTerm: string;
  children: (props: FriendScheduleState) => React.ReactNode;
};

// There is nothing to update when no friends are loaded
const NO_FRIENDS: FriendScheduleState = {
  friendScheduleData: defaultFriendScheduleData,
  updateFriendTermData: () => undefined,
  updateFriendInfo: () => undefined,
};

/**
 * Loads the schedules that friends have shared with the user.
 * Only the compare panel uses them, and they come from a Cloud Function that
 * can take seconds to start, so this renders its children right away
 * (with no friends) and loads them in the background.
 * `FriendsStatusContext` says whether they have arrived.
 */
function GroupLoadFriendScheduleData({
  accountState,
  currentTerm,
  children,
}: GroupLoadFriendScheduleDataProps): React.ReactElement {
  const [loaded, setLoaded] = useState<FriendScheduleState | null>(null);
  const [pendingStatus, setPendingStatus] = useState<FriendsStatus>('loading');

  let status: FriendsStatus = 'loaded';
  if (accountState.type === 'signedIn' && loaded === null) {
    status = pendingStatus;
  }

  return (
    <FriendsStatusContext.Provider value={status}>
      {accountState.type === 'signedIn' && (
        <FriendScheduleLoader
          key={accountState.id}
          accountState={accountState}
          currentTerm={currentTerm}
          setLoaded={setLoaded}
          setPendingStatus={setPendingStatus}
        />
      )}
      {children(loaded ?? NO_FRIENDS)}
    </FriendsStatusContext.Provider>
  );
}

type FriendScheduleLoaderProps = {
  accountState: SignedIn;
  currentTerm: string;
  setLoaded: (next: FriendScheduleState | null) => void;
  setPendingStatus: (next: FriendsStatus) => void;
};

/**
 * `useRawFriendDataFromFirebase`, with a function that edits a draft
 */
function useFriendData(account: SignedIn): LoadingState<{
  rawFriendData: Immutable<FriendData>;
  updateFriendData: Updater<FriendData>;
}> {
  const state = useRawFriendDataFromFirebase(account);
  const setFriendData = state.type === 'loaded' && state.result.setFriendData;
  const updateFriendData = useImmerUpdater<FriendData>(
    (setFriendData || ignore) as (
      next: (current: FriendData) => FriendData
    ) => void
  );
  if (state.type !== 'loaded') return state;
  const { rawFriendData } = state.result;
  return { type: 'loaded', result: { rawFriendData, updateFriendData } };
}

/**
 * Runs the stages that load friends' schedules without rendering anything,
 * and passes on the result.
 */
function FriendScheduleLoader({
  accountState,
  currentTerm,
  setLoaded,
  setPendingStatus,
}: FriendScheduleLoaderProps): React.ReactElement {
  // These stages run next to the app and don't hold it up,
  // so they report their status instead of showing a skeleton
  const renderPending = ({ type }: { type: string }): React.ReactElement => (
    <Report
      value={type === 'loading' ? 'loading' : 'error'}
      onChange={setPendingStatus}
    />
  );

  return (
    <Stage
      use={useFriendData}
      args={[accountState]}
      renderPending={renderPending}
    >
      {({ rawFriendData, updateFriendData }): React.ReactElement => (
        <Stage
          use={useExtractFriendTermData}
          args={[{ currentTerm, rawFriendData, updateFriendData }]}
          renderPending={renderPending}
        >
          {({ termFriendData, updateFriendTermData }): React.ReactElement => (
            <Stage
              use={useRawFriendScheduleDataFromFirebaseFunction}
              args={[{ currentTerm, termFriendData }]}
              renderPending={renderPending}
            >
              {({
                friendScheduleData: rawFriendScheduleData,
              }): React.ReactElement => (
                <Stage
                  use={useExtractFriendInfo}
                  args={[
                    {
                      rawFriendScheduleData,
                      friendInfo: rawFriendData.info,
                      updateFriendData,
                    },
                  ]}
                  renderPending={renderPending}
                >
                  {({
                    friendScheduleData,
                    updateFriendInfo,
                  }): React.ReactElement => (
                    <ReportFriends
                      friendScheduleData={friendScheduleData}
                      updateFriendTermData={updateFriendTermData}
                      updateFriendInfo={updateFriendInfo}
                      onChange={setLoaded}
                    />
                  )}
                </Stage>
              )}
            </Stage>
          )}
        </Stage>
      )}
    </Stage>
  );
}

function Report({
  value,
  onChange,
}: {
  value: FriendsStatus;
  onChange: (next: FriendsStatus) => void;
}): React.ReactElement | null {
  // This is a layout effect so that friends from a previous term or account
  // are never shown, not even for a single frame
  useLayoutEffect(() => onChange(value), [value, onChange]);
  return null;
}

function ReportFriends({
  friendScheduleData,
  updateFriendTermData,
  updateFriendInfo,
  onChange,
}: FriendScheduleState & {
  onChange: (next: FriendScheduleState | null) => void;
}): React.ReactElement | null {
  useLayoutEffect(() => {
    onChange({ friendScheduleData, updateFriendTermData, updateFriendInfo });
  }, [friendScheduleData, updateFriendTermData, updateFriendInfo, onChange]);
  // Clear them once they stop being loaded, like when the term changes
  useLayoutEffect(() => (): void => onChange(null), [onChange]);
  return null;
}

type ContextProviderProps = {
  terms: Term[];
  currentTerm: string;
  setTerm: (next: string) => void;
  currentVersion: string;
  setVersion: (next: string) => void;
  oscar: Oscar;
  scheduleVersion: Immutable<ScheduleVersion>;
  updateScheduleVersion: (
    applyDraft: (
      draft: Draft<ScheduleVersion>
    ) => void | Immutable<ScheduleVersion>
  ) => void;
  termScheduleData: Immutable<TermScheduleData>;
  updateTermScheduleData: (
    applyDraft: (
      draft: Draft<TermScheduleData>
    ) => void | Immutable<TermScheduleData>
  ) => void;
  accountState: AccountContextValue;
  friendScheduleData: Immutable<FriendScheduleData>;
  updateFriendTermData: (
    applyDraft: (
      draft: Draft<FriendTermData>
    ) => void | Immutable<FriendTermData>
  ) => void;
  updateFriendInfo: (
    applyDraft: (draft: Draft<FriendInfo>) => void | Immutable<FriendInfo>
  ) => void;
  children: React.ReactNode;
};

/**
 * Handles making all loaded data available to the rest of the app
 * via the contexts `TermsContext`, `ScheduleContext`, and `AccountContext`.
 * Additionally, this function memoizes the context values
 * as well as any derived values that go into them.
 */
function ContextProvider({
  terms,
  currentTerm,
  setTerm,
  currentVersion,
  setVersion,
  oscar,
  scheduleVersion,
  updateScheduleVersion,
  termScheduleData,
  updateTermScheduleData,
  accountState,
  friendScheduleData,
  updateFriendTermData,
  updateFriendInfo,
  children,
}: ContextProviderProps): React.ReactElement {
  const [courseContainerTab, setCourseContainerTab] = useState<number>(COURSES);

  // Create a `updateSchedule` function
  const updateSchedule = useCallback(
    (
      applyDraft: (draft: Draft<Schedule>) => void | Immutable<Schedule>
    ): void => {
      updateScheduleVersion((draft) => {
        draft.schedule = produce(draft.schedule, (subDraft) =>
          castDraft(applyDraft(subDraft))
        );
      });
    },
    [updateScheduleVersion]
  );

  // Create a `patchSchedule` function
  const patchSchedule = useCallback(
    (patch: Partial<Schedule>): void => {
      updateSchedule((draft) => ({
        ...(original(draft) ?? defaultSchedule),
        ...patch,
      }));
    },
    [updateSchedule]
  );

  // Derive the list of all version names (and IDs)
  // in the order of their `createdAt` field.
  const allVersionNames = useMemo<{ id: string; name: string }[]>(() => {
    const versions = Object.entries(termScheduleData.versions).map(
      ([versionId, { name }]) => ({ id: versionId, name })
    );
    versions.sort((a, b) => {
      const createdAtA = termScheduleData.versions[a.id]?.createdAt ?? '';
      const createdAtB = termScheduleData.versions[b.id]?.createdAt ?? '';
      return lexicographicCompare(createdAtA, createdAtB);
    });
    return versions;
  }, [termScheduleData.versions]);

  const allFriends = useMemo<
    Record<string, Record<string, FriendShareData>>
  >(() => {
    const f = {} as Record<string, Record<string, FriendShareData>>;
    Object.entries(termScheduleData.versions).forEach(
      ([versionId, { friends }]) => {
        f[versionId] = friends;
      }
    );
    return f;
  }, [termScheduleData.versions]);

  // Get all version-related actions
  const {
    addNewVersion,
    deleteVersion,
    renameVersion,
    cloneVersion,
    deleteFriendRecord,
  } = useVersionActions({
    updateTermScheduleData,
    setVersion,
    currentVersion,
  });

  // Create a rename friend function.
  const renameFriend = useCallback(
    (id: string, newName: string): void => {
      updateFriendInfo((draft) => {
        const existingDraft = draft[id];
        if (existingDraft === undefined) {
          softError(
            new ErrorWithFields({
              message:
                "renameFriend called with current friend id that doesn't exist; ignoring",
              fields: {
                allFriendNames: Object.entries(draft).map(
                  ([friendId, { name }]) => ({
                    id: friendId,
                    name,
                  })
                ),
                id,
                friendCount: Object.keys(draft).length,
                newName,
              },
            })
          );
          return;
        }

        existingDraft.name = newName;
      });
    },
    [updateFriendInfo]
  );

  // Memoize the context values so that they are stable
  const scheduleContextValue = useMemo<ScheduleContextValue>(
    () => [
      {
        term: currentTerm,
        oscar,
        currentVersion,
        allVersionNames,
        allFriends,
        currentFriends: scheduleVersion.friends ?? {},
        ...castDraft(scheduleVersion.schedule),
        versions: termScheduleData.versions,
        courseContainerTab,
      },
      {
        setTerm,
        patchSchedule,
        updateSchedule,
        setCurrentVersion: setVersion,
        addNewVersion,
        deleteVersion,
        deleteFriendRecord,
        renameVersion,
        cloneVersion,
        setCourseContainerTab,
      },
    ],
    [
      currentTerm,
      oscar,
      currentVersion,
      allVersionNames,
      allFriends,
      scheduleVersion.friends,
      scheduleVersion.schedule,
      setTerm,
      patchSchedule,
      updateSchedule,
      setVersion,
      addNewVersion,
      deleteFriendRecord,
      deleteVersion,
      renameVersion,
      cloneVersion,
      termScheduleData.versions,
      courseContainerTab,
      setCourseContainerTab,
    ]
  );

  const friendContextValue = useMemo<FriendContextValue>(
    () => [
      {
        friends: friendScheduleData,
      },
      {
        renameFriend,
        updateFriendTermData,
        updateFriendInfo,
      },
    ],
    [friendScheduleData, renameFriend, updateFriendTermData, updateFriendInfo]
  );

  return (
    <TermsContext.Provider value={terms}>
      <ScheduleContext.Provider value={scheduleContextValue}>
        <AccountContext.Provider value={accountState}>
          <FriendContext.Provider value={friendContextValue}>
            {children}
          </FriendContext.Provider>
        </AccountContext.Provider>
      </ScheduleContext.Provider>
    </TermsContext.Provider>
  );
}
