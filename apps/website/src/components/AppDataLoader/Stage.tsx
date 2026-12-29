import React from 'react';

import { LoadingState, LoadingStateLoaded } from '../../types';
import { AppSkeleton, AppSkeletonProps, SkeletonContent } from '../App/content';
import LoadingDisplay from '../LoadingDisplay';

type PendingState = Exclude<LoadingState<never>, LoadingStateLoaded<never>>;
type RenderPending = (state: PendingState) => React.ReactElement;

export type StageSkeletonProps = Omit<AppSkeletonProps, 'children'>;

/**
 * Shows the app without its content while something is loading or has an error.
 * `skeletonProps` can make parts of the header work in the meantime.
 */
export function showSkeleton(
  name: string,
  skeletonProps?: StageSkeletonProps
): RenderPending {
  return function renderSkeleton(state): React.ReactElement {
    return (
      <AppSkeleton {...skeletonProps}>
        <SkeletonContent>
          <LoadingDisplay state={state} name={name} />
        </SkeletonContent>
      </AppSkeleton>
    );
  };
}

type WhenLoadedProps<Result> = {
  state: LoadingState<Result>;
  renderPending: RenderPending;
  children: (result: Result) => React.ReactNode;
};

/** Renders its children once the state is loaded */
export function WhenLoaded<Result>({
  state,
  renderPending,
  children,
}: WhenLoadedProps<Result>): React.ReactElement {
  if (state.type !== 'loaded') return renderPending(state);
  return <>{children(state.result)}</>;
}

type StageProps<Args extends unknown[], Result> = {
  use: (...args: Args) => LoadingState<Result>;
  args: Args;
} & Omit<WhenLoadedProps<Result>, 'state'>;

/**
 * One step of loading the app. It runs the hook `use` with `args`, and only
 * renders its children once the hook has a result. That way, the next step
 * (inside `children`) can depend on this one.
 * To change `use`, also change `key`, since React can't swap hooks.
 */
export default function Stage<Args extends unknown[], Result>({
  use: useStage,
  args,
  renderPending,
  children,
}: StageProps<Args, Result>): React.ReactElement {
  return (
    <WhenLoaded state={useStage(...args)} renderPending={renderPending}>
      {children}
    </WhenLoaded>
  );
}
