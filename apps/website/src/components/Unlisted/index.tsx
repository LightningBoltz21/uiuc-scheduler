import React, { useId } from 'react';
import { faCircleInfo, faTrash } from '@fortawesome/free-solid-svg-icons';

import { classes, getContentClassName } from '../../utils/misc';
import { ActionRow } from '..';

export type UnlistedProps = {
  label: string;
  color?: string;
  onRemove: () => void;
};

/**
 * Takes the place of a course or section in the user's schedule that isn't in
 * the course data any more, usually because it was cancelled.
 */
export default function Unlisted({
  label,
  color,
  onRemove,
}: UnlistedProps): React.ReactElement {
  const id = useId();
  return (
    <div
      className={classes(
        'Course',
        color != null && getContentClassName(color),
        'default'
      )}
      style={{ backgroundColor: color }}
    >
      <ActionRow
        label={label}
        actions={[
          // The first button covers the whole row, so it can't be "Remove"
          {
            icon: faCircleInfo,
            tooltip: 'It was probably cancelled',
            id: `${id}-info`,
          },
          {
            icon: faTrash,
            tooltip: 'Remove',
            id: `${id}-remove`,
            onClick: onRemove,
          },
        ]}
      >
        <div className="course-row">
          <span>No longer in Course Explorer</span>
        </div>
      </ActionRow>
    </div>
  );
}
