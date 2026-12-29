import React from 'react';

import { ErrorWithFields } from '../log';

/**
 * Lets any component change the CRNs that the calendar previews.
 * The current CRNs are left out (`null`): every section in the course list uses
 * this context, so including them would re-render the whole list each time the
 * mouse moves to another section.
 */
export type OverlayCrnsContextValue = [null, (next: string[]) => void];
export const OverlayCrnsContext = React.createContext<OverlayCrnsContextValue>([
  null,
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
