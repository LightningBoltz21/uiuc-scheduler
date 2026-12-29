import React, { useEffect, useRef, useState } from 'react';
import { ITooltip, Tooltip as ReactTooltip } from 'react-tooltip';

/**
 * Works the same as `ReactTooltip`, but only mounts it
 * once its anchor is hovered or focused for the first time.
 * `ReactTooltip` measures the page to find its position when it is mounted,
 * even if it's hidden, and that is slow for a list with hundreds of tooltips.
 */
export default function Tooltip(props: ITooltip): React.ReactElement | null {
  const { anchorId, isOpen } = props;
  const [isNeeded, setIsNeeded] = useState(false);
  const isAnchorActive = useRef(false);

  // This runs on every render, since the anchor element can be replaced
  useEffect(() => {
    if (isNeeded || anchorId === undefined) return;
    const anchor = document.getElementById(anchorId);
    if (anchor === null) return;

    const handleActive = (): void => {
      isAnchorActive.current = true;
      setIsNeeded(true);
    };
    const handleInactive = (): void => {
      isAnchorActive.current = false;
    };
    anchor.addEventListener('mouseenter', handleActive);
    anchor.addEventListener('focus', handleActive);
    anchor.addEventListener('mouseleave', handleInactive);
    anchor.addEventListener('blur', handleInactive);
    return (): void => {
      anchor.removeEventListener('mouseenter', handleActive);
      anchor.removeEventListener('focus', handleActive);
      anchor.removeEventListener('mouseleave', handleInactive);
      anchor.removeEventListener('blur', handleInactive);
    };
  });

  // `ReactTooltip` wasn't there yet for the event that it was mounted for,
  // so repeat it. Child effects run first, so it is listening by now.
  useEffect(() => {
    if (!isNeeded || !isAnchorActive.current || anchorId === undefined) return;
    document
      .getElementById(anchorId)
      ?.dispatchEvent(new MouseEvent('mouseenter'));
  }, [isNeeded, anchorId]);

  if (!isNeeded && !isOpen) return null;
  return <ReactTooltip {...props} />;
}
