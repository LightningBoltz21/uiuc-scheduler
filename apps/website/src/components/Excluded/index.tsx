import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';

import './stylesheet.scss';

export type ExcludedProps = {
  /** Section IDs or names of instructors */
  names: string[];
  onInclude: (name: string) => void;
};

/**
 * Lists what was excluded from the combinations,
 * and lets the user bring each one back.
 */
export default function Excluded({
  names,
  onInclude,
}: ExcludedProps): React.ReactElement | null {
  if (names.length === 0) return null;
  return (
    <div className="Excluded">
      <span className="title">Excluded:</span>
      {names.map((name) => (
        <button
          type="button"
          key={name}
          title="Include in Combinations"
          aria-label={`Include ${name} in Combinations`}
          onClick={(): void => onInclude(name)}
        >
          <FontAwesomeIcon icon={faPlus} />
          {name}
        </button>
      ))}
    </div>
  );
}
