import React from 'react';

import { classes } from '../../utils/misc';

import './stylesheet.scss';

export type ButtonProps = {
  className?: string;
  disabled?: boolean;
  href?: string;
  onClick?: (e: React.SyntheticEvent<HTMLDivElement>) => void;
  children?: React.ReactNode;
  id?: string;
  // Accessible name, needed whenever the button only contains an icon
  'aria-label'?: string;
};

export default function Button({
  className,
  disabled = false,
  href,
  onClick,
  children,
  id,
  'aria-label': ariaLabel,
}: ButtonProps): React.ReactElement {
  if (disabled)
    return (
      <div
        className={classes('Button', 'disabled', className)}
        id={id}
        aria-label={ariaLabel}
      >
        {children}
      </div>
    );

  if (href != null)
    return (
      <a
        className={classes('Button', className)}
        href={href}
        rel="noopener noreferrer"
        target="_blank"
        id={id}
        aria-label={ariaLabel}
      >
        {children}
      </a>
    );

  return (
    <div
      className={classes('Button', className)}
      onClick={onClick}
      tabIndex={0}
      onKeyDown={(event): void => {
        // The same keys as for a real button
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (onClick == null) return;
        event.preventDefault();
        onClick(event);
      }}
      role="button"
      id={id}
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
}
