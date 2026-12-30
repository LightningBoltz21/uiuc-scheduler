import React, { useEffect, useRef } from 'react';
import { faTimes } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { classes } from '../../utils/misc';
import { Button } from '..';

import './stylesheet.scss';

export type NavDrawerProps = {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
};

/**
 * Renders a nav drawer and the overlay when it is open
 */
export default function NavDrawer({
  open,
  onClose,
  children,
}: NavDrawerProps): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  // Lets the keyboard and screen readers start in the menu,
  // and go back to where they were afterwards
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('.drawer-close')?.focus();
    return (): void => opener?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Not when a dialog is on top of it
      if (ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return (): void => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      <div
        className={classes('drawer-overlay', open && 'open')}
        tabIndex={-1}
        onClick={onClose}
        role="presentation"
      />
      <div className={classes('drawer-outer', open && 'open')} ref={ref}>
        <div className="drawer-header">
          <Button
            className="drawer-close"
            onClick={onClose}
            aria-label="Close Menu"
          >
            <FontAwesomeIcon className="icon" fixedWidth icon={faTimes} />
          </Button>
        </div>
        {children}
      </div>
    </>
  );
}
