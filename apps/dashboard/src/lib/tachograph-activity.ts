import type {
  TachographActivityDay,
  TachographFinding,
  TachographWeek,
  TachographActivityState,
  TachographDaySegment,
} from '@wagonwise/contracts/tachograph';

/** The words for each state, as a driver or an office would say them. */
export const STATE_NAMES: Readonly<Record<TachographActivityState, string>> = {
  drive: 'Driving',
  work: 'Other work',
  available: 'Available',
  rest: 'Break or rest',
  unknown: 'Not known',
};

/** The order they are listed in: what the day was spent on, most active first. */
export const STATE_ORDER: readonly TachographActivityState[] = [
  'drive',
  'work',
  'available',
  'rest',
  'unknown',
];

/** Minutes as a person reads a length of time: "4h 30", "45 min", "0 min". */
export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}`;
}

/** A minute of the day as a clock time: 495 is "08:15"; the end of the day, 1440, is "24:00". */
export function clockText(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

const EXCEEDS_TEXT = {
  continuous_driving: 'past 4h 30 of driving without a break that counts',
  daily_driving: 'past the daily driving limit',
} as const;

/** What a stretch of a day says, for a hover or a screen reader: "Driving 08:15 to 10:30 (2h 15)". */
export function segmentText(segment: TachographDaySegment): string {
  const entered = segment.manual ? ', entered by hand with the card out' : '';
  const over = (segment.exceeds ?? []).map((e) => `, ${EXCEEDS_TEXT[e]}`).join('');
  return `${STATE_NAMES[segment.state]} ${clockText(segment.from)} to ${clockText(segment.to)} (${durationText(segment.to - segment.from)})${entered}${over}`;
}

export type DayTotals = Readonly<Record<TachographActivityState, number>>;

/** How many minutes of the day were spent in each state. Time with no record is in none of them. */
export function dayTotals(segments: readonly TachographDaySegment[]): DayTotals {
  const totals: Record<TachographActivityState, number> = {
    drive: 0,
    work: 0,
    available: 0,
    rest: 0,
    unknown: 0,
  };
  for (const s of segments) totals[s.state] += s.to - s.from;
  return totals;
}

const DAY_MS = 86_400_000;
const dayNumber = (isoDate: string): number =>
  Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);
const isoOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** How many days the portal asks for at a time. */
export const ACTIVITY_WINDOW_DAYS = 14;

/** The days from `from` to `to`, both included, newest first. */
export function daysNewestFirst(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = dayNumber(to); d >= dayNumber(from); d--) days.push(isoOf(d));
  return days;
}

/** The window of `ACTIVITY_WINDOW_DAYS` days ending on `to`. */
export function windowEndingOn(to: string): { from: string; to: string } {
  return { from: isoOf(dayNumber(to) - ACTIVITY_WINDOW_DAYS + 1), to };
}

/**
 * The window one step earlier or later, kept inside the days the files cover: it never ends after the last day with a record, and
 * never starts a whole window before the first. `direction` is -1 for older, 1 for newer.
 */
export function stepWindow(
  to: string,
  direction: -1 | 1,
  covered: { from: string; to: string },
): string {
  const moved = isoOf(dayNumber(to) + direction * ACTIVITY_WINDOW_DAYS);
  const earliestEnd = isoOf(dayNumber(covered.from) + ACTIVITY_WINDOW_DAYS - 1);
  const lowest = earliestEnd > covered.to ? covered.to : earliestEnd;
  if (moved > covered.to) return covered.to;
  return moved < lowest ? lowest : moved;
}

/** Whether a further step older or newer would go anywhere. */
export function canStep(
  to: string,
  direction: -1 | 1,
  covered: { from: string; to: string },
): boolean {
  return stepWindow(to, direction, covered) !== to;
}

/** The card numbers days were read from, when more than one: those files are not all the same card, so it is worth saying. */
export function cardNumbersIn(days: readonly TachographActivityDay[]): string[] {
  const numbers = new Set(days.flatMap((d) => (d.cardNumber === undefined ? [] : [d.cardNumber])));
  return numbers.size > 1 ? [...numbers].sort() : [];
}

/** Whether any of the day's driving is past a limit. */
export function hasExcess(day: TachographActivityDay): boolean {
  return (day.segments ?? []).some((s) => (s.exceeds ?? []).length > 0);
}

const dateText = (isoDate: string): string =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/**
 * A possible infringement in plain words. It says what the card file shows and what the limit is; it does not say a rule was broken,
 * which only the legal record, read by someone trained to, can.
 */
export function findingText(f: TachographFinding): string {
  const driving = durationText(f.minutes);
  const limit = durationText(f.limitMinutes);
  switch (f.kind) {
    case 'continuous_driving':
      return `${dateText(f.date)}: ${driving} of driving with no break that counts (limit ${limit}), over the limit from ${clockText(f.minute)}`;
    case 'daily_driving':
      return `${dateText(f.date)}: ${driving} of driving between daily rests (limit ${limit}${f.limitMinutes === 540 ? ', the two 10-hour days this week already used' : ''}), over the limit from ${clockText(f.minute)}`;
    case 'weekly_driving':
      return `Week of ${dateText(f.date)}: ${driving} of driving in the week (limit ${limit})`;
    case 'fortnightly_driving':
      return `Weeks of ${dateText(f.date)} and the week after: ${driving} of driving in the two weeks (limit ${limit})`;
    case 'daily_rest':
      return `${dateText(f.date)}: no daily rest of ${limit} seen in the 24 hours from ${clockText(f.minute)} (the longest rest seen in them was ${driving}, counting any time not known)`;
    case 'reduced_daily_rests':
      return `${dateText(f.date)}: ${f.minutes} daily rests of under 11h since the last weekly rest, from the one starting ${clockText(f.minute)} (limit ${f.limitMinutes})`;
    case 'weekly_rest':
      return `${dateText(f.date)}: no weekly rest of 24h or more had started by ${clockText(f.minute)}, six days after the last one ended`;
  }
}

/** A fixed week's driving as a line: "Week of 2 Nov: 41h 20 driving (5 of 7 days have records)". */
export function weekText(w: TachographWeek): string {
  return `Week of ${dateText(w.weekStart)}: ${durationText(w.drivingMinutes)} driving (${w.daysWithRecords} of 7 days have records)`;
}

/** The weekly driving limit, in minutes, for colouring a week's total. */
export const WEEKLY_LIMIT_MINUTES = 3360;
