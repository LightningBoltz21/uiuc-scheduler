import {
  faDownload,
  faCalendarAlt,
  faPaste,
  faCaretDown,
  faMugHot,
  faCircleCheck,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import React, { useEffect, useState } from 'react';

import { Button } from '..';
import {
  LARGE_MOBILE_BREAKPOINT,
  LARGE_DESKTOP_BREAKPOINT,
  DONATE_LINK,
} from '../../constants';
import useMedia from '../../hooks/useMedia';
import { AccountContextValue } from '../../contexts/account';
import { DropdownMenu, DropdownMenuAction } from '../Select';
import AccountDropdown from '../AccountDropdown';
import ShareIcon from '../ShareIcon';

import './stylesheet.scss';

export type HeaderActionBarProps = {
  accountState: AccountContextValue | { type: 'loading' };
  /** Returns whether they were copied */
  onCopyCrns?: () => boolean;
  enableCopyCrns?: boolean;
  onExportCalendar?: () => void;
  enableExportCalendar?: boolean;
  onDownloadCalendar?: () => void;
  /** Leave this out while the schedule is loading */
  enableDownloadCalendar?: boolean;
};

// How long the "Export" button says "Copied!"
const COPIED_MS = 3000;

/**
 * Displays the icon buttons (with optional text)
 * that appear at the top of the app in the header,
 * or if on a small mobile device, at the top of the app nav drawer,
 * This component is a simple display component,
 * letting any substantive state be passed in as props.
 */
export default function HeaderActionBar({
  accountState,
  onCopyCrns = (): boolean => false,
  enableCopyCrns = false,
  onExportCalendar = (): void => undefined,
  enableExportCalendar = false,
  onDownloadCalendar = (): void => undefined,
  enableDownloadCalendar,
}: HeaderActionBarProps): React.ReactElement {
  // The number of times that the CRNs were copied while the message is shown
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    if (copies === 0) return undefined;
    const timeout = setTimeout(() => setCopies(0), COPIED_MS);
    return (): void => clearTimeout(timeout);
  }, [copies]);

  // Coalesce the export options into the props for a single <DropdownMenu>
  const enableExport =
    enableCopyCrns || enableDownloadCalendar || enableExportCalendar;
  const exportActions: DropdownMenuAction[] = [];
  if (enableDownloadCalendar) {
    exportActions.push({
      label: 'Download image',
      icon: faDownload,
      onClick: onDownloadCalendar,
      id: 'export-download',
    });
  }
  if (enableExportCalendar) {
    exportActions.push({
      label: 'ICS (Calendar) file',
      icon: faCalendarAlt,
      onClick: onExportCalendar,
      id: 'export-calendar',
    });
  }
  if (enableCopyCrns) {
    exportActions.push({
      label: 'Copy CRNs to clipboard',
      icon: faPaste,
      onClick: (): void => {
        if (onCopyCrns()) setCopies(copies + 1);
      },
      id: 'export-copy-crn',
    });
  }

  if (!enableExport) {
    exportActions.push({
      label: (
        <div className="header-action-bar__export-hint">
          Select sections or add an event first.
        </div>
      ),
    });
  }

  // On small mobile screens and on large desktop,
  // left-anchor the "Export" dropdown.
  // Otherwise, anchor it to the right.
  const lowerBound = LARGE_MOBILE_BREAKPOINT;
  const upperBound = LARGE_DESKTOP_BREAKPOINT;
  const shouldRightAnchorExportDropdown = useMedia(
    `(min-width: ${lowerBound}px) and (max-width: ${upperBound}px)`
  );

  return (
    <div className="header-action-bar">
      <Button
        href={DONATE_LINK}
        className="header-action-bar__button"
        aria-label="Tips"
      >
        <FontAwesomeIcon
          className="header-action-bar__button-icon"
          fixedWidth
          icon={faMugHot}
        />

        <div className="header-action-bar__button-text">Tips</div>
      </Button>

      <DropdownMenu
        label={copies > 0 ? 'Copied!' : 'Export'}
        disabled={!enableExport && enableDownloadCalendar === undefined}
        items={exportActions}
        menuAnchor={shouldRightAnchorExportDropdown ? 'right' : 'left'}
        className="header-action-bar__button"
      >
        <div className="header-action-bar__export-dropdown-content">
          {copies > 0 ? (
            <>
              <FontAwesomeIcon
                className="header-action-bar__button-icon"
                fixedWidth
                icon={faCircleCheck}
              />
              <div>Copied!</div>
            </>
          ) : (
            <>
              <ShareIcon className="header-action-bar__button-icon" />
              <div className="header-action-bar__button-text">Export</div>
            </>
          )}
          <FontAwesomeIcon fixedWidth icon={faCaretDown} />
        </div>
      </DropdownMenu>

      <AccountDropdown state={accountState} />
    </div>
  );
}
