/**
 * What a driver card download says about the card's activity. `readCardActivity` is the short answer kept beside the file when it
 * arrives: the first and last day it holds records for, and on how many of those days the holder had the card in a tachograph and was
 * driving, working or available. `readCardDays` is the whole of it, a day at a time with each change of activity to the minute and the
 * day's distance, and is used only when a manager opens a driver's page: nothing but the short answer is stored.
 *
 * It is best effort, and it never judges a file: one that does not read gives `undefined` and is kept all the same. The walk checks
 * the records against each other as it goes and gives nothing, never a shorter period, if anything does not add up.
 *
 * Where the layout comes from (facts only; none of the code of these is used):
 * - the driver activity file is tag `0504`. It starts with two bytes for where the oldest day's record starts and two for where the
 *   newest starts (counted from the end of those four bytes), then a cyclic buffer, the rest of the file, that the records are written
 *   into and wrap round the end of (open-source parsers traconiq/tachoparser and way-platform/tachograph-go, EU Regulation 2016/799
 *   Annex 1C appendix 1 2.9 and 2.17);
 * - a day's record is: 2 bytes for the length of the record before it, 2 for its own length, 4 for the day (seconds since 1 January
 *   1970, big endian, midnight UTC), 2 for the day's presence counter, 2 for the distance, then 2 bytes for each change of activity.
 *   The records are walked from the newest back, each pointing at the one before by its previous length;
 * - a change of activity is 16 bits, `s c p aa ttttttttttt`: `s` the driver slot (0) or the co-driver's, `c` single or crew, `p` 0 when
 *   the card is in a tachograph and 1 when it is not, `aa` break or rest (0), availability (1), work (2) or driving (3), and `t` the
 *   minute of the day. When `p` is 1 the card was not in a tachograph, and `c` then says whether the activity is known (1: entered by
 *   hand by the driver) or not (0: unknown, and `aa` is not to be read), per EU 2016/799 Annex 1C appendix 1. The record length of a
 *   day with just a rest before midnight is 14 bytes: the card was not used.
 *   These were checked against way-platform/tachograph-go's test records, which are real card data made anonymous: 189 days from
 *   1 January to 7 July 2020, 106 of them such days of rest, 83 days with the card in use; and every change and distance of all 189
 *   days against that project's own decoded output (the days with the card out are rest entered by hand, and a withdrawal leaves
 *   unknown time).
 *
 * Only the first generation file has been checked against data. The second generation file (appendix `02`) has the same layout in both
 * parsers, and is read only when a file has no first generation copy (a second generation card's download holds both).
 */

import { FIRST_GENERATION_DATA, records, SECOND_GENERATION_DATA } from './card-file-records.js';

/** What the holder was doing: driving, other work, available, or a break or rest; or not known (the card was out and nothing entered). */
export type ActivityState = 'drive' | 'work' | 'available' | 'rest' | 'unknown';

/** From this minute of the day (UTC) the holder was in this state, until the next change. */
export interface ActivityChange {
  readonly minute: number;
  readonly state: ActivityState;
  /** Whether the card was in a tachograph. A change with the card out is a withdrawal (unknown) or something the driver entered. */
  readonly cardIn: boolean;
  /** The card was in a tachograph that had two drivers (the crew bit): the co-driver rules apply, not the solo ones. */
  readonly crew: boolean;
}

/** One day of a driver card's activity, as the card holds it. */
export interface CardDay {
  /** The day, `YYYY-MM-DD` (a UTC day). */
  readonly date: string;
  /** The distance the card recorded for the day, in kilometres. */
  readonly distanceKm: number;
  readonly changes: readonly ActivityChange[];
}

export interface CardActivity {
  /** The first day the card holds a record for, `YYYY-MM-DD` (a UTC day). */
  readonly from: string;
  /** The last day the card holds a record for, `YYYY-MM-DD`. */
  readonly to: string;
  /** Days in that period on which the card was in a tachograph and driving, work or availability was recorded on it. */
  readonly workDays: number;
}

const DRIVER_ACTIVITY_FILE = 0x0504;
const POINTERS_LENGTH = 4;
const HEADER_LENGTH = 12;
const CHANGE_LENGTH = 2;
/** A day has at most one change a minute. */
const MOST_CHANGES = 1440;
const EARLIEST_DAY = Date.UTC(2000, 0, 1) / 1000;
const LATEST_DAY = Date.UTC(2100, 0, 1) / 1000;
const NOT_IN_TACHOGRAPH = 0x2000;
const ACTIVITY_MASK = 0x1800;
const MINUTE_MASK = 0x07ff;
/** With the card not in a tachograph: 1 when the activity was entered by hand, 0 when it is not known. */
const ENTERED_BY_HAND = 0x4000;
/** With the card in, the same bit says the vehicle had a crew (two drivers) rather than one. */
const CREW = 0x4000;
const STATES: readonly ActivityState[] = ['rest', 'available', 'work', 'drive'];

/** The days of the activity file, oldest first, or nothing if the records do not add up. */
function walk(data: Uint8Array): CardDay[] | undefined {
  const size = data.length - POINTERS_LENGTH;
  if (size < HEADER_LENGTH) return undefined;
  const oldest = ((data[0] as number) << 8) | (data[1] as number);
  const newest = ((data[2] as number) << 8) | (data[3] as number);
  if (oldest >= size || newest >= size) return undefined;
  const byte = (at: number): number => data[POINTERS_LENGTH + (at % size)] as number;
  const word = (at: number): number => (byte(at) << 8) | byte(at + 1);

  let at = newest;
  let newerDay = Infinity;
  /** What the record just after this one says the length of this one is: they must agree. */
  let expectedLength: number | undefined;
  let total = 0;
  const days: CardDay[] = [];
  for (let step = 0; step <= Math.ceil(size / (HEADER_LENGTH + CHANGE_LENGTH)); step++) {
    const previousLength = word(at);
    const length = word(at + 2);
    if (length < HEADER_LENGTH || (length - HEADER_LENGTH) % CHANGE_LENGTH !== 0) return undefined;
    if ((length - HEADER_LENGTH) / CHANGE_LENGTH > MOST_CHANGES) return undefined;
    if (expectedLength !== undefined && length !== expectedLength) return undefined;
    total += length;
    if (total > size) return undefined;

    const day =
      ((byte(at + 4) << 24) >>> 0) + (byte(at + 5) << 16) + (byte(at + 6) << 8) + byte(at + 7);
    if (day < EARLIEST_DAY || day >= LATEST_DAY || day >= newerDay) return undefined;

    const changes: ActivityChange[] = [];
    for (let change = HEADER_LENGTH; change < length; change += CHANGE_LENGTH) {
      const value = word(at + change);
      const minute = value & MINUTE_MASK;
      if (minute >= MOST_CHANGES) return undefined;
      const cardIn = (value & NOT_IN_TACHOGRAPH) === 0;
      const known = cardIn || (value & ENTERED_BY_HAND) !== 0;
      changes.push({
        minute,
        state: known ? (STATES[(value & ACTIVITY_MASK) >> 11] as ActivityState) : 'unknown',
        cardIn,
        crew: cardIn && (value & CREW) !== 0,
      });
    }
    days.push({
      date: new Date(day * 1000).toISOString().slice(0, 10),
      distanceKm: word(at + 10),
      changes,
    });

    if (at === oldest) return days.reverse();
    // The oldest record's own "previous length" is left over from what was there before, so it is never used.
    if (previousLength < HEADER_LENGTH) return undefined;
    expectedLength = previousLength;
    newerDay = day;
    at = (at - previousLength + size) % size;
    if (previousLength > size) return undefined;
  }
  return undefined;
}

/**
 * Every day a driver card download holds activity for, oldest first, each with its changes of activity, or `undefined` when the file
 * does not read as one (or has no activity on it).
 */
export function readCardDays(bytes: Uint8Array): CardDay[] | undefined {
  try {
    const all = records(bytes).filter((r) => r.file === DRIVER_ACTIVITY_FILE);
    for (const appendix of [FIRST_GENERATION_DATA, SECOND_GENERATION_DATA]) {
      const record = all.find((r) => r.appendix === appendix);
      if (record === undefined) continue;
      const days = walk(record.data);
      if (days !== undefined) return days;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** Whether the card was in a tachograph and the holder was driving, working or available at some point in the day. */
export const workedOn = (day: CardDay): boolean =>
  day.changes.some((c) => c.cardIn && c.state !== 'rest');

/**
 * The period a driver card download holds activity for, and the days worked in it, or `undefined` when the file does not read as one
 * (or has no activity on it).
 */
export function readCardActivity(bytes: Uint8Array): CardActivity | undefined {
  const days = readCardDays(bytes);
  const first = days?.[0];
  const last = days?.at(-1);
  if (days === undefined || first === undefined || last === undefined) return undefined;
  return { from: first.date, to: last.date, workDays: days.filter(workedOn).length };
}

/** A stretch of one day, from a minute to a minute (UTC), in one state. */
export interface DaySegment {
  readonly from: number;
  readonly to: number;
  readonly state: ActivityState;
  /** The card was out and the driver entered the activity by hand. */
  readonly manual: boolean;
  /** Present, and true, when the vehicle had a crew of two drivers: left off for one driver, so a day of one driver is unchanged. */
  readonly crew?: true;
}

const MINUTES_IN_A_DAY = 1440;

/**
 * The day as stretches of time: each change lasts until the next one, the last until midnight. Time before the first change is left
 * out (nothing is recorded for it). A day whose changes are not in time order does not read cleanly and gives `undefined`, never a
 * guess at what order was meant.
 *
 * `lastOfFile` is for the newest day in a file: a file stops recording where it was taken, which can be well before midnight, so the
 * last change is not known to last that long and its stretch is left out (time that is not known) instead of run on to the end of the
 * day. A day that a later file also holds is read from that file, where it is complete.
 */
export function daySegments(day: CardDay, lastOfFile = false): DaySegment[] | undefined {
  const segments: DaySegment[] = [];
  for (const [i, change] of day.changes.entries()) {
    const next = day.changes[i + 1];
    const to = next === undefined ? (lastOfFile ? change.minute : MINUTES_IN_A_DAY) : next.minute;
    if (to < change.minute) return undefined;
    if (to === change.minute) continue;
    const manual = !change.cardIn && change.state !== 'unknown';
    const last = segments.at(-1);
    if (
      last !== undefined &&
      last.state === change.state &&
      last.manual === manual &&
      (last.crew === true) === change.crew &&
      last.to === change.minute
    ) {
      segments[segments.length - 1] = { ...last, to };
    } else {
      segments.push({
        from: change.minute,
        to,
        state: change.state,
        manual,
        ...(change.crew ? { crew: true as const } : {}),
      });
    }
  }
  return segments;
}
