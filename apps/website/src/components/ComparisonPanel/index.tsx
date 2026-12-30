import React, { useState, useContext, useId, useCallback } from 'react';
import { Tooltip as ReactTooltip } from 'react-tooltip';
import { faShare } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { CombinationContainer, ComparisonContainer } from '..';
import { AccountContext } from '../../contexts/account';
import { classes } from '../../utils/misc';
import InvitationModal from '../InvitationModal';
import LoginModal from '../LoginModal';

import './stylesheet.scss';

export type ComparisonPanelProps = {
  handleCompareSchedules: (
    compare?: boolean,
    pinnedSchedules?: string[],
    pinSelf?: boolean,
    expanded?: boolean,
    overlaySchedules?: string[]
  ) => void;
  pinnedSchedules: string[];
  compare: boolean;
  expanded: boolean;
  shareBackRemount: number;
};

export default function ComparisonPanel({
  handleCompareSchedules,
  pinnedSchedules,
  compare,
  expanded,
  shareBackRemount,
}: ComparisonPanelProps): React.ReactElement {
  const [hover, setHover] = useState(false);
  const [tooltipY, setTooltipY] = useState(0);
  const [invitationOpen, setInvitationOpen] = useState(false);
  const tooltipId = useId();
  const [loginOpen, setLoginOpen] = useState(false);
  const hideLogin = useCallback(() => setLoginOpen(false), []);

  const hideInvitation = useCallback(() => setInvitationOpen(false), []);

  const { type } = useContext(AccountContext);

  const handleHover = useCallback((e: React.MouseEvent) => {
    setHover(true);
    setTooltipY(e.clientY);
  }, []);

  const handleOpenInvitation = useCallback(() => {
    if (type === 'signedIn') {
      setInvitationOpen(true);
    } else {
      setLoginOpen(true);
    }
  }, [type]);

  const handleTogglePanel = useCallback(() => {
    if (type === 'signedIn') {
      handleCompareSchedules(!compare, undefined, undefined);
    } else {
      setLoginOpen(true);
    }
  }, [type, compare, handleCompareSchedules]);

  const handleToggleExpanded = useCallback(() => {
    handleCompareSchedules(undefined, undefined, undefined, !expanded);
    setHover(false);
  }, [expanded, handleCompareSchedules]);

  return (
    <div className="comparison-panel">
      <div
        className={classes('drawer', expanded && 'opened')}
        role="button"
        tabIndex={0}
        aria-label={expanded ? 'Collapse' : 'Expand for More Options'}
        aria-expanded={expanded}
        onClick={handleToggleExpanded}
        onKeyDown={(e): void => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          handleToggleExpanded();
        }}
        onMouseEnter={(e: React.MouseEvent): void => {
          handleHover(e);
        }}
        onMouseLeave={(): void => setHover(false)}
        id={tooltipId}
      >
        <div className={classes('drawer-line', expanded && 'opened')} />
        <div className="icon">
          <div className={classes('arrow', expanded && 'right')} />
        </div>
        <div className={classes('drawer-line', expanded && 'opened')} />
        <ReactTooltip
          key={tooltipY}
          anchorId={tooltipId}
          className="tooltip"
          variant="dark"
          isOpen={hover}
          setIsOpen={setHover}
          delayShow={20}
          delayHide={100}
          offset={70 - tooltipY}
        >
          <p>{expanded ? 'Collapse' : 'Expand for More Options'}</p>
        </ReactTooltip>
      </div>
      <div className={classes('panel', !expanded && 'closed')}>
        <InvitationModal show={invitationOpen} onHide={hideInvitation} />
        <div className="invite-panel">
          <button
            type="button"
            onClick={handleOpenInvitation}
            className="invite-button"
          >
            <FontAwesomeIcon fixedWidth icon={faShare} />
            <div>Share Schedule</div>
          </button>
        </div>
        <div className="comparison-header">
          <p className="header-title">Compare Schedules</p>
          <p className="header-text">{compare ? 'On' : 'Off'}</p>
          <label className="switch" htmlFor="comparison-checkbox">
            <input
              className={classes(compare && 'checked')}
              type="checkbox"
              id="comparison-checkbox"
              role="switch"
              aria-label="Compare Schedules"
              checked={compare}
              onChange={handleTogglePanel}
            />
            <div className="slider round" />
          </label>
        </div>
        {compare && (
          <ComparisonContainer
            handleCompareSchedules={handleCompareSchedules}
            pinnedSchedules={pinnedSchedules}
            shareBackRemount={shareBackRemount}
          />
        )}
        <div className="combination">
          <p className="content-title">Schedule Combinations</p>
          <CombinationContainer compare={compare} />
        </div>
        <LoginModal show={loginOpen} onHide={hideLogin} comparison />
      </div>
    </div>
  );
}
