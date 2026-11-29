import type {
  TachographActivityDay,
  TachographFinding,
  TachographWeek,
  TachographActivityState,
  TachographDaySegment,
  TachographRuleSet,
  TachographWorkingDays,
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
    case 'domestic_daily_driving':
      return `${dateText(f.date)}: ${driving} of driving in a working day, the 24 hours from the start of duty (limit ${limit}), over the limit from ${clockText(f.minute)}`;
    case 'domestic_duty':
      return `${dateText(f.date)}: ${driving} on duty, driving and other work, in a working day with driving in it (limit ${limit}), over the limit from ${clockText(f.minute)}`;
  }
}

/** A fixed week's driving as a line: "Week of 2 Nov: 41h 20 driving (5 of 7 days have records)". */
export function weekText(w: TachographWeek): string {
  return `Week of ${dateText(w.weekStart)}: ${durationText(w.drivingMinutes)} driving (${w.daysWithRecords} of 7 days have records)`;
}

/** The weekly driving limit, in minutes, for colouring a week's total. */
export const WEEKLY_LIMIT_MINUTES = 3360;

/** The choices of rules, in the order they are offered, with what each is for. */
export const RULE_SETS: readonly { value: TachographRuleSet; name: string; hint: string }[] = [
  {
    value: 'assimilated',
    name: 'EU rules (assimilated)',
    hint: 'Most goods vehicles over 3.5 tonnes.',
  },
  {
    value: 'gb_domestic',
    name: 'GB domestic rules',
    hint: 'Goods vehicles exempt from the EU rules, on journeys within Great Britain.',
  },
  {
    value: 'gb_domestic_light_goods',
    name: 'GB domestic rules, without the duty limit',
    hint: 'A goods vehicle of 3.5 tonnes or under used for inspection, repair, maintenance, installation, commercial travelling or similar work.',
  },
];

/** What was checked, and what was not, for the rules a driver is on. */
export function checkedNote(ruleSet: TachographRuleSet): string {
  const closing =
    'This is from the card files, not the legal record: it is a pointer for someone trained to read a tachograph, not a finding that a rule was broken, and nothing here says a driver kept to the rules.';
  if (ruleSet === 'assimilated') {
    return (
      'Checked: driving with no break (4h 30, then 45 minutes, or 15 and then 30), daily driving (9 hours, 10 twice a week), and 56 hours a week and 90 hours in two weeks; a daily rest of 9 hours (or 3 hours then 9) in each 24 hours after the last one; no more than three daily rests under 11 hours between weekly rests; and a weekly rest of 24 hours or more starting within six days of the last. These are the assimilated EU rules GOV.UK gives for most goods vehicles over 3.5 tonnes. Not checked: whether a weekly rest was long enough (45 hours, or 24 made up later), working time, vehicles on GB domestic rules (choose them above for a driver on those), exemptions, and anything the files do not hold. A rest broken by up to two stretches of an hour in all (as a ferry or train allows) is counted as one, since the card does not say when one was. Driving is never counted from time that is not known, and a week with days missing only shows the driving the files hold. A rest is only reported missing where the files hold all of the 24 hours or six days, and time that is not known, or days with no record, may have been the rest, so they count towards it. Time with two drivers is left out of the daily rest check. A fixed week runs Monday to Sunday, UTC. ' +
      closing
    );
  }
  const duty =
    ruleSet === 'gb_domestic'
      ? 'no more than 11 hours on duty, driving and other work, in a working day that has driving in it'
      : 'the 11 hour duty limit is not checked, because it does not apply to a goods vehicle of 3.5 tonnes or under used for inspection, repair, maintenance, installation, commercial travelling and a few other kinds of work';
  return (
    `Checked against the GB domestic rules for goods vehicles (GOV.UK): no more than 10 hours of driving in a working day, and ${duty}. A working day is the 24 hours from the start of duty, with any later duty that starts inside them counted in as far as it falls inside. A week in which no day has more than 4 hours of driving is exempt and is not checked. The domestic rules for goods vehicles have no break, daily rest or weekly rest, so none are checked, and none of the EU limits are. ` +
    'Not checked: driving off the road in agriculture, forestry, quarrying or construction work, which does not count and which the card does not show; that an owner-driver is on duty only when driving or working on the vehicle or its load, where the card\'s "other work" may include more; days partly under the EU rules; exemptions. A working day is judged only where its start is known, which is after a rest of 24 hours or more known all the way, or straight after another working day, so the first days at the start of the period are not judged. Availability and time that is not known are not counted as duty. Many vehicles on the domestic rules have no tachograph, so the card may not hold those days. Times are UTC, and a week runs Monday to Sunday. ' +
    closing
  );
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * What the GB domestic check actually looked at, so "no possible infringements" is never read as more than it is. A working day whose
 * start is not known is not checked at all.
 */
export function workingDaysText(w: TachographWorkingDays): string {
  const parts = [`${plural(w.judged, 'working day', 'working days')} checked`];
  if (w.exempt > 0) {
    parts.push(`${w.exempt} in a week with no day over 4 hours of driving, which is exempt`);
  }
  if (w.notJudged > 0) {
    parts.push(
      `${w.notJudged} not checked, because where they started is not known (a rest of 24 hours or more has to be seen first)`,
    );
  }
  return parts.join(', ');
}

/** The heading over the findings: when nothing was found, it says how much was checked if that is not everything. */
export function findingsHeading(
  count: number,
  workingDays: TachographWorkingDays | undefined,
): string {
  if (count === 1) return '1 possible infringement in these days';
  if (count > 1) return `${count} possible infringements in these days`;
  if (workingDays !== undefined && workingDays.judged === 0) {
    return workingDays.notJudged > 0
      ? 'No working days could be checked in these days'
      : 'No possible infringements found in these days, but no working day was checked';
  }
  if (workingDays !== undefined && workingDays.notJudged > 0) {
    return 'No possible infringements found in the working days that could be checked';
  }
  return 'No possible infringements found in these days';
}
