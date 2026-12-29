import React from 'react';

import { classes } from '../../utils/misc';

import './stylesheet.scss';

export type TabProps = {
  label: string;
  onClick: () => void;
  active?: boolean;
  className?: string;
};

/**
 * Renders a single top-level tab that is used in a horizontal list
 */
export default function Tab({
  label,
  active = false,
  onClick,
  className,
}: TabProps): React.ReactElement {
  return (
    <button
      className={classes('Tab', active && 'active', className)}
      onClick={onClick}
      type="button"
      id={label}
    >
      {label}
    </button>
  );
}
