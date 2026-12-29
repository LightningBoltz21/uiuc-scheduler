import { Immutable } from 'immer';

import { Combination, Event } from '../../types';

/**
 * What a sorting option compares. Lower is always better:
 *  - `totalSpan`: time from the first class to the last class of each day
 *  - `averageEnd`: average time that the last class of each day ends
 *  - `averageStart`: average time that the first class of each day starts,
 *    negated so that later is better
 */
export type Ranking = 'totalSpan' | 'averageEnd' | 'averageStart';

export default class SortingOption {
  label: string;

  /** Must rank combinations the same way as `calculateFactor` */
  ranking: Ranking;

  calculateFactor: (combo: Combination, events: Immutable<Event[]>) => number;

  constructor(
    label: string,
    ranking: Ranking,
    calculateFactor: (combo: Combination, events: Immutable<Event[]>) => number
  ) {
    this.label = label;
    this.ranking = ranking;
    this.calculateFactor = calculateFactor;
  }
}
