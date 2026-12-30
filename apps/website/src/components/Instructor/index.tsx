import React, { useCallback, useContext, useId, useState } from 'react';
import {
  faAngleDown,
  faAngleUp,
  faBan,
  faGraduationCap,
} from '@fortawesome/free-solid-svg-icons';

import { classes, simplifyName, unique } from '../../utils/misc';
import { Section as SectionBean } from '../../data/beans';
import { ActionRow, Section } from '..';
import { ScheduleContext } from '../../contexts';
import Excluded from '../Excluded';

import './stylesheet.scss';

export type InstructorProps = {
  color: string | undefined;
  name: string;
  sections: SectionBean[];
  gpa: string;
};

export default function Instructor({
  color,
  name,
  sections,
  gpa,
}: InstructorProps): React.ReactElement {
  const [{ pinnedCrns, excludedCrns }, { patchSchedule }] =
    useContext(ScheduleContext);
  const [expanded, setExpanded] = useState(true);

  const includeSection = useCallback(
    (section: SectionBean) => {
      patchSchedule({
        excludedCrns: excludedCrns.filter((crn) => crn !== section.crn),
      });
    },
    [excludedCrns, patchSchedule]
  );

  const excludeSections = useCallback(
    (sectionList: SectionBean[]) => {
      const crns = sectionList.map((section) => section.crn);
      patchSchedule({
        excludedCrns: unique([...excludedCrns, ...crns]),
        pinnedCrns: pinnedCrns.filter((crn) => !crns.includes(crn)),
      });
    },
    [excludedCrns, pinnedCrns, patchSchedule]
  );

  const instructorPinned = sections.some((section) =>
    pinnedCrns.includes(section.crn)
  );

  const includedSections = sections.filter(
    (section) => !excludedCrns.includes(section.crn)
  );
  const excludedSections = sections.filter((section) =>
    excludedCrns.includes(section.crn)
  );

  // Not based on the name: an apostrophe in it (O'Brien) crashes ReactTooltip
  const ratingsTooltipId = useId();
  const excludeTooltipId = useId();
  return (
    <div className={classes('Instructor', !expanded && 'divider-bottom')}>
      <ActionRow
        label={name || 'Not Assigned'}
        actions={[
          {
            icon: expanded ? faAngleUp : faAngleDown,
            onClick: (): void => setExpanded(!expanded),
            'aria-label': expanded ? 'Hide Sections' : 'Show Sections',
          },
          !['TBA', 'Not Assigned', 'Unassigned Instructor'].includes(name)
            ? {
                icon: faGraduationCap,
                tooltip: 'View Instructor Ratings',
                href: `http://www.ratemyprofessors.com/search/professors/1112?q=${encodeURIComponent(
                  simplifyName(name)
                )}`,
                id: ratingsTooltipId,
              }
            : null,
          {
            icon: faBan,
            id: excludeTooltipId,
            tooltip: 'Exclude from Combinations',
            onClick: (): void => excludeSections(sections),
          },
        ]}
        style={instructorPinned ? { backgroundColor: color } : undefined}
      >
        <div className="instructor-row">
          <span className="gpa">Instructor GPA: {gpa || 'N/A'}</span>
        </div>
      </ActionRow>
      {expanded && (
        <div className={classes('section-container', 'nested')}>
          {includedSections.map((section) => {
            const pinned = pinnedCrns.includes(section.crn);
            return (
              <Section
                key={section.id}
                className="divider-bottom"
                section={section}
                color={color}
                pinned={pinned}
              />
            );
          })}
          <Excluded
            names={excludedSections.map((section) => section.id)}
            onInclude={(id): void => {
              const section = excludedSections.find((other) => other.id === id);
              if (section !== undefined) includeSection(section);
            }}
          />
        </div>
      )}
    </div>
  );
}
