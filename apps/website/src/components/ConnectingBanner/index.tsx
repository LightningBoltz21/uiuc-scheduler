import React, { useContext, useEffect, useState } from 'react';

import { IsViewOnlyContext } from '../../contexts/account';

import './stylesheet.scss';

// Most of the time it connects before anyone could read this
const DELAY_MS = 1000;

/**
 * Explains why nothing can be edited
 * while a copy of the account's schedules is shown
 */
export default function ConnectingBanner(): React.ReactElement | null {
  const isViewOnly = useContext(IsViewOnlyContext);
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    if (!isViewOnly) return undefined;
    const timeout = window.setTimeout(() => setIsShown(true), DELAY_MS);
    return (): void => {
      window.clearTimeout(timeout);
      setIsShown(false);
    };
  }, [isViewOnly]);

  if (!isShown) return null;
  return (
    <div className="connecting-banner" role="status">
      Connecting to your account. You can look around, but you can&apos;t make
      changes yet.
    </div>
  );
}
