import React, {
  KeyboardEvent,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Immutable, castDraft } from 'immer';

import Button from '../Button';
import { classes, getRandomColor, timeToString } from '../../utils/misc';
import { CLOSE, DAYS, OPEN } from '../../constants';
import { IsViewOnlyContext, ScheduleContext } from '../../contexts';
import { Event as EventData } from '../../types';

import './stylesheet.scss';

export type EventAddProps = {
  className?: string;
  event?: Immutable<EventData>;
  setFormShown?: (next: boolean) => void;
};

const DAY_NAMES: Record<string, string> = {
  M: 'Monday',
  T: 'Tuesday',
  W: 'Wednesday',
  R: 'Thursday',
  F: 'Friday',
};

/** Gets the minutes since midnight, or -1 if there is no time yet */
function parseTime(time: string): number {
  const split = time.split(':').map((str) => Number(str));

  if (typeof split[0] !== 'undefined' && typeof split[1] !== 'undefined') {
    return split[0] * 60 + split[1];
  }
  return -1; // invalid time string
}

/** Says what is wrong with the times that are filled in so far */
function getTimeError(start: string, end: string): string {
  const times = [start, end].map(parseTime).filter((time) => time !== -1);
  const [first, second] = times;
  if (first !== undefined && second !== undefined && second <= first) {
    return 'Start time must be before end time.';
  }
  if (times.some((time) => time < OPEN || time > CLOSE)) {
    return 'Event must be between 08:00 AM and 10:00 PM.';
  }
  return '';
}

export default function EventAdd({
  className,
  event,
  setFormShown,
}: EventAddProps): React.ReactElement {
  const [{ events, colorMap }, { patchSchedule }] = useContext(ScheduleContext);
  const isViewOnly = useContext(IsViewOnlyContext);
  const [eventName, setEventName] = useState(event?.name || '');
  const [selectedTags, setSelectedTags] = useState(
    event?.days ? [...event.days] : []
  );
  const [start, setStart] = useState(
    event?.period.start ? timeToString(event.period.start, false, true) : ''
  );
  const [end, setEnd] = useState(
    event?.period.end ? timeToString(event.period.end, false, true) : ''
  );
  const error = getTimeError(start, end);
  const submitDisabled =
    eventName === '' ||
    selectedTags.length === 0 ||
    start === '' ||
    end === '' ||
    error !== '';

  const onSubmit = useCallback((): void => {
    // Keeps the text, since nothing can be saved until it's connected
    if (isViewOnly) return;

    const parsedStart = parseTime(start);
    const parsedEnd = parseTime(end);

    if (event) {
      const newEvents = castDraft(events).map((existingEvent) =>
        existingEvent.id === event.id
          ? {
              ...existingEvent,
              name: eventName,
              period: {
                start: parsedStart,
                end: parsedEnd,
              },
              days: selectedTags,
            }
          : existingEvent
      );

      patchSchedule({
        events: newEvents,
      });

      if (setFormShown) {
        setFormShown(false);
      }
    } else {
      const eventId = new Date().getTime().toString();
      const newEvent = {
        id: eventId,
        name: eventName,
        period: {
          start: parsedStart,
          end: parsedEnd,
        },
        days: selectedTags,
      };

      patchSchedule({
        events: [...castDraft(events), newEvent],
        colorMap: {
          ...colorMap,
          [eventId]: getRandomColor(Object.values(colorMap)),
        },
      });

      setEventName('');
      setSelectedTags([]);
      setStart('');
      setEnd('');
    }
  }, [
    isViewOnly,
    event,
    eventName,
    start,
    end,
    selectedTags,
    events,
    colorMap,
    patchSchedule,
    setFormShown,
  ]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>): void => {
      if (e.key === 'Enter') {
        if (!submitDisabled) {
          onSubmit();
        }

        e.preventDefault();
      }
      if (e.key === 'Escape') setFormShown?.(false);
    },
    [onSubmit, submitDisabled, setFormShown]
  );

  // The event can be dragged on the calendar while it's being edited.
  // This only takes over what changed, and keeps the rest of what was typed.
  const savedStart = event?.period.start;
  const savedEnd = event?.period.end;
  const savedDays = event?.days.join('');
  useEffect(() => {
    if (savedStart === undefined || savedEnd === undefined) return;
    setStart(timeToString(savedStart, false, true));
    setEnd(timeToString(savedEnd, false, true));
  }, [savedStart, savedEnd]);
  useEffect(() => {
    if (savedDays !== undefined) setSelectedTags(savedDays.split(''));
  }, [savedDays]);

  const nameInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);
  return (
    <div className={classes('EventAdd', className)}>
      <form className="add">
        <table>
          <tbody>
            <tr>
              <td>
                <div
                  className={classes('label', eventName.length > 0 && 'active')}
                >
                  Name
                </div>
              </td>
              <td className="input">
                <input
                  ref={nameInputRef}
                  type="text"
                  value={eventName}
                  onChange={(e): void => setEventName(e.target.value)}
                  placeholder="Event Name"
                  onKeyDown={handleKeyDown}
                />
              </td>
            </tr>
            <tr>
              <td>
                <div
                  className={classes(
                    'label',
                    selectedTags.length > 0 && 'active'
                  )}
                >
                  Days
                </div>
              </td>
              <td className="tag-container">
                {DAYS.map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    className={classes(
                      'tag',
                      selectedTags.includes(tag) && 'active'
                    )}
                    title={DAY_NAMES[tag]}
                    aria-label={DAY_NAMES[tag]}
                    aria-pressed={selectedTags.includes(tag)}
                    onClick={(): void => {
                      if (selectedTags.includes(tag)) {
                        setSelectedTags(selectedTags.filter((x) => x !== tag));
                      } else {
                        setSelectedTags([...selectedTags, tag]);
                      }
                    }}
                    onKeyDown={(e): void => {
                      // Here, Enter chooses the day
                      if (e.key !== 'Enter') handleKeyDown(e);
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </td>
            </tr>
            <tr>
              <td>
                <div className={classes('label', start !== '' && 'active')}>
                  Start
                </div>
              </td>
              <td className="input">
                <input
                  type="time"
                  aria-label="Start"
                  className={classes(start === '' && 'empty')}
                  value={start}
                  onChange={(e): void => setStart(e.target.value)}
                  onKeyDown={handleKeyDown}
                />
              </td>
            </tr>
            <tr>
              <td>
                <div className={classes('label', end !== '' && 'active')}>
                  End
                </div>
              </td>
              <td className="input">
                <input
                  type="time"
                  aria-label="End"
                  className={classes(end === '' && 'empty')}
                  value={end}
                  onChange={(e): void => setEnd(e.target.value)}
                  onKeyDown={handleKeyDown}
                />
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="submit">
                <Button
                  className="button"
                  disabled={submitDisabled}
                  onClick={onSubmit}
                  id="event-add-button"
                >
                  {event?.id ? 'Save' : 'Add'}
                </Button>
                {setFormShown && (
                  <Button
                    className="button cancel"
                    onClick={(): void => setFormShown(false)}
                  >
                    Cancel
                  </Button>
                )}
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </form>
    </div>
  );
}
