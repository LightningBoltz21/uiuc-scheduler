import React, { useEffect, useId, useRef, useState } from 'react';

import { classes } from '../../utils/misc';
import { PALETTE } from '../../constants';

import './stylesheet.scss';

// What screen readers call the colors of each row and column in `PALETTE`
const SHADES = ['Light', 'Medium', 'Dark'];
const HUES = [
  'black',
  'gray',
  'white',
  'red',
  'orange',
  'yellow',
  'lime',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
];

export type PaletteProps = {
  className?: string;
  color: string | null;
  onSelectColor: (newColor: string) => void;
  /** Called when the mouse, finger or keyboard is done with it */
  onClose: () => void;
};

export default function Palette({
  className,
  color,
  onSelectColor,
  onClose,
}: PaletteProps): React.ReactElement {
  const name = useId();
  const ref = useRef<HTMLDivElement>(null);
  // The button that opened it, which also closes it
  const [opener] = useState(() => {
    const { activeElement, body } = document;
    return activeElement === body ? null : (activeElement as HTMLElement);
  });

  // Lets the arrow keys choose a color right away
  useEffect(() => {
    const colors = ref.current?.querySelectorAll('input');
    const current = Array.from(colors ?? []).find(({ checked }) => checked);
    (current ?? colors?.[0])?.focus({ preventScroll: true });
  }, []);

  // Without a mouse, `onMouseLeave` may never run
  useEffect(() => {
    const handlePointerDown = ({ target }: Event): void => {
      const isUsed = [ref.current, opener].some((element) =>
        element?.contains(target as Node)
      );
      if (!isUsed) onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return (): void =>
      document.removeEventListener('pointerdown', handlePointerDown);
  }, [opener, onClose]);

  return (
    <div
      className={classes('Palette', className)}
      role="radiogroup"
      aria-label="Color"
      tabIndex={-1}
      ref={ref}
      onMouseLeave={onClose}
      onKeyDown={(e): void => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
        opener?.focus();
      }}
      onBlur={({ currentTarget, relatedTarget }): void => {
        if (relatedTarget === null || relatedTarget === opener) return;
        if (!currentTarget.contains(relatedTarget)) onClose();
      }}
    >
      {PALETTE.map((colors, i) => (
        <div className="palette-row" key={i}>
          {colors.map((paletteColor, j) => (
            <div
              className={classes('color', paletteColor === color && 'frame')}
              key={paletteColor}
              style={{ backgroundColor: paletteColor }}
            >
              <input
                type="radio"
                name={name}
                aria-label={`${SHADES[i] ?? ''} ${HUES[j] ?? ''}`}
                checked={paletteColor === color}
                onChange={(): void => {
                  onSelectColor(paletteColor);
                  // It can cover the name of the course
                  if (window.matchMedia('(hover: none)').matches) onClose();
                }}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
