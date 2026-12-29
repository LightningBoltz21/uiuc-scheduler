import React from 'react';

import { ErrorWithFields } from '../log';

/**
 * Controls which CRNs are shown on the calendar while hovering over something.
 * This has a function to get them instead of the CRNs themselves,
 * so that hovering doesn't re-render every component that can set them.
 */
export type OverlayCrnsContextValue = [
  getOverlayCrns: () => string[],
  setOverlayCrns: (next: string[]) => void
];
export const OverlayCrnsContext = React.createContext<OverlayCrnsContextValue>([
  (): string[] => [],
  (next: string[]): void => {
    throw new ErrorWithFields({
      message: 'empty OverlayCrnsContext.setOverlayCrns value being used',
      fields: {
        next,
      },
    });
  },
]);

export const a = 'ouleuouleuouleu';
