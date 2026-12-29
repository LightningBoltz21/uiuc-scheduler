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
  SignedIn,
} from '../../contexts/account';
import { Oscar } from '../../data/beans';
import { COURSES } from '../../constants';
import useVersionActions from '../../data/hooks/useVersionActions';
import {
  Schedule,
  defaultSchedule,
  TermScheduleData,
  ScheduleVersion,
  ScheduleData,
  FriendTermData,
  FriendInfo,
  FriendScheduleData,
  FriendShareData,
  defaultFriendScheduleData,
} from '../../data/types';
import { lexicographicCompare } from '../../utils/misc';
import {
  StageLoadUIState,
  StageLoadTerms,
  StageEnsureValidTerm,
  StageLoadAccount,
  StageLoadRawFriendDataFromFirebase,
  StageLoadRawScheduleDataHybrid,
  StageMigrateScheduleData,
  StageCreateScheduleDataProducer,
  StageExtractTermScheduleData,
  StageStartOscarDownload,
  StageLoadOscarData,
  StageExtractScheduleVersion,
  StageSkeletonProps,
  StageCreateFriendDataProducer,
  StageExtractFriendTermData,
  StageLoadRawFriendScheduleDataFromFirebaseFunction,
  StageExtractFriendInfo,
  StageSeedSampleSchedule,
} from './stages';
import { softError, ErrorWithFields } from '../../log';
import { Term } from '../../types';

export type DataLoaderProps = {
  children: React.ReactNode;
};

/**
 * Handles loading all relevant data and provide valid values
 * for the Terms, Term, and Account contexts before rendering its `children`.
 * Works by having a series of "stages" implemented as components,
 * where each stage doesn't render its children until its ready.
 * Until then, they won't run the function passed in to their `children` prop
 * and will instead show an intermediate loading state,
 * complete with an app "skeleton" that includes the footer/header.
 */
export default function DataLoader({
  children,
}: DataLoaderProps): React.ReactElement {
  return (
    <StageLoadUIState>
      {({
        // The values gotten from `StageLoadUIState` are "raw"--
        // they may not point to valid terms/versions.
        // As such, we use the two `StageExtract...` components
        // to maintain the invariant that there are valid terms/versions,
        // and the output of those stages are the "non-raw" versions
        // of `currentTermRaw` and `currentVersionRaw`.
        currentTerm: currentTermRaw,
        setTerm,
        currentVersion: currentVersionRaw,
        setVersion,
      }): React.ReactElement => (
        <StageLoadTerms>
          {({ terms }): React.ReactElement => (
            <StageEnsureValidTerm
              terms={terms}
              setTerm={setTerm}
              currentTermRaw={currentTermRaw}
            >
              {({ currentTerm }): React.ReactElement => {
                // From here down, we can pass
                // the `termsState` value to the `skeletonProps`
                // prop on each stage to allow the user to switch terms
                // even as the rest of the app is loading.
                const termsState = {
                  terms,
                  onChangeTerm: setTerm,
                  currentTerm,
                };
                return (
                  <StageStartOscarDownload term={currentTerm}>
                    {({ oscarState }): React.ReactElement => (
                      <StageLoadAccount skeletonProps={{ termsState }}>
                        {({ accountState }): React.ReactElement => (
                          <GroupLoadScheduleData
                            accountState={accountState}
                            skeletonProps={{ termsState, accountState }}
                          >
                            {({
                              scheduleData,
                              updateScheduleData,
                            }): React.ReactElement => (
                              <StageExtractTermScheduleData
                                skeletonProps={{ termsState, accountState }}
                                currentTerm={currentTerm}
                                scheduleData={scheduleData}
                                updateScheduleData={updateScheduleData}
                              >
                                {({
                                  termScheduleData,
                                  updateTermScheduleData,
                                }): React.ReactElement => (
                                  <GroupLoadFriendScheduleData
                                    accountState={accountState}
                                    currentTerm={currentTerm}
                                  >
                                    {({
                                      friendScheduleData,
                                      updateFriendTermData,
                                      updateFriendInfo,
                                    }): React.ReactElement => (
                                      <StageLoadOscarData
                                        skeletonProps={{
                                          termsState,
                                          accountState,
                                        }}
                                        oscarState={oscarState}
                                      >
                                        {({ oscar }): React.ReactElement => (
                                          <StageExtractScheduleVersion
                                            skeletonProps={{
                                              termsState,
                                              accountState,
                                            }}
                                            currentVersionRaw={
                                              currentVersionRaw
                                            }
                                            setVersion={setVersion}
                                            termScheduleData={termScheduleData}
                                            updateTermScheduleData={
                                              updateTermScheduleData
                                            }
                                          >
                                            {({
                                              currentVersion,
                                              scheduleVersion,
                                              updateScheduleVersion,
                                            }): React.ReactElement => (
                                              <StageSeedSampleSchedule
                                                skeletonProps={{
                                                  termsState,
                                                  accountState,
                                                }}
                                                oscar={oscar}
                                                scheduleData={scheduleData}
                                                currentTerm={currentTerm}
                                                currentVersion={currentVersion}
                                                updateScheduleVersion={
                                                  updateScheduleVersion
                                                }
                                              >
                                                {(): React.ReactElement => (
                                                  <ContextProvider
                                                    terms={terms}
                                                    currentTerm={currentTerm}
                                                    setTerm={setTerm}
                                                    currentVersion={
                                                      currentVersion
                                                    }
                                                    setVersion={setVersion}
                                                    oscar={oscar}
                                                    scheduleVersion={
                                                      scheduleVersion
                                                    }
                                                    updateScheduleVersion={
                                                      updateScheduleVersion
                                                    }
                                                    termScheduleData={
                                                      termScheduleData
                                                    }
                                                    updateTermScheduleData={
                                                      updateTermScheduleData
                                                    }
                                                    accountState={accountState}
                                                    friendScheduleData={
                                                      friendScheduleData
                                                    }
                                                    updateFriendTermData={
                                                      updateFriendTermData
                                                    }
                                                    updateFriendInfo={
                                                      updateFriendInfo
                                                    }
                                                  >
                                                    {children}
                                                  </ContextProvider>
                                                )}
                                              </StageSeedSampleSchedule>
                                            )}
                                          </StageExtractScheduleVersion>
                                        )}
                                      </StageLoadOscarData>
                                    )}
                                  </GroupLoadFriendScheduleData>
                                )}
                              </StageExtractTermScheduleData>
                            )}
                          </GroupLoadScheduleData>
                        )}
                      </StageLoadAccount>
                    )}
                  </StageStartOscarDownload>
                );
              }}
            </StageEnsureValidTerm>
          )}
        </StageLoadTerms>
      )}
    </StageLoadUIState>
  );
}

// Private sub-components

type GroupLoadScheduleDataProps = {
  skeletonProps?: StageSkeletonProps;
  accountState: AccountContextValue;
  children: (props: {
    scheduleData: Immutable<ScheduleData>;
    updateScheduleData: (
      applyDraft: (draft: Draft<ScheduleData>) => void | Immutable<ScheduleData>
    ) => void;
  }) => React.ReactNode;
};

/**
 * Groups together stages related to loading schedule data
 * and migrating it as needed.
 */
function GroupLoadScheduleData({
  skeletonProps,
  accountState,
  children,
}: GroupLoadScheduleDataProps): React.ReactElement {
  return (
    <StageLoadRawScheduleDataHybrid
      skeletonProps={skeletonProps}
      accountState={accountState}
    >
      {({ rawScheduleData, setRawScheduleData }): React.ReactElement => (
        <StageMigrateScheduleData
          skeletonProps={skeletonProps}
          rawScheduleData={rawScheduleData}
          setRawScheduleData={setRawScheduleData}
        >
          {({ scheduleData, setScheduleData }): React.ReactElement => (
            <StageCreateScheduleDataProducer setScheduleData={setScheduleData}>
              {({ updateScheduleData }): React.ReactElement => (
                <>{children({ scheduleData, updateScheduleData })}</>
              )}
            </StageCreateScheduleDataProducer>
          )}
        </StageMigrateScheduleData>
      )}
    </StageLoadRawScheduleDataHybrid>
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
 * Runs the stages that load friends' schedules without rendering anything,
 * and passes on the result.
 */
function FriendScheduleLoader({
  accountState,
  currentTerm,
  setLoaded,
  setPendingStatus,
}: FriendScheduleLoaderProps): React.ReactElement {
  const renderPending = (status: FriendsStatus): React.ReactElement => (
    <Report value={status} onChange={setPendingStatus} />
  );

  return (
    <StageLoadRawFriendDataFromFirebase
      renderPending={renderPending}
      accountState={accountState}
    >
      {({ rawFriendData, setFriendData }): React.ReactElement => (
        <StageCreateFriendDataProducer setFriendData={setFriendData}>
          {({ updateFriendData }): React.ReactElement => (
            <StageExtractFriendTermData
              renderPending={renderPending}
              currentTerm={currentTerm}
              rawFriendData={rawFriendData}
              updateFriendData={updateFriendData}
            >
              {({
                termFriendData,
                updateFriendTermData,
              }): React.ReactElement => (
                <StageLoadRawFriendScheduleDataFromFirebaseFunction
                  renderPending={renderPending}
                  currentTerm={currentTerm}
                  termFriendData={termFriendData}
                >
                  {({ rawFriendScheduleData }): React.ReactElement => (
                    <StageExtractFriendInfo
                      renderPending={renderPending}
                      rawFriendScheduleData={rawFriendScheduleData}
                      friendInfo={rawFriendData.info}
                      updateFriendData={updateFriendData}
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
                    </StageExtractFriendInfo>
                  )}
                </StageLoadRawFriendScheduleDataFromFirebaseFunction>
              )}
            </StageExtractFriendTermData>
          )}
        </StageCreateFriendDataProducer>
      )}
    </StageLoadRawFriendDataFromFirebase>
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
