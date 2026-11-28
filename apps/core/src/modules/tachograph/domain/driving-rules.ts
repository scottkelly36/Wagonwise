/**
 * Driving time against the limits, worked out from a driver's days as the card holds them. It marks possible infringements: from the
 * card file, not the legal record, and never a statement that a driver kept to the rules.
 *
 * What is checked (the assimilated EU drivers' hours rules, which GOV.UK gives for most goods vehicles over 3.5 tonnes, checked against
 * its "Assimilated and AETR rules on drivers' hours" guidance on 2026-11-28):
 * - continuous driving: after 4 hours 30 of driving a break of 45 minutes, or one of at least 15 minutes followed by one of at least 30;
 * - daily driving: 9 hours between daily rests, 10 hours twice in a fixed week;
 * - weekly driving: 56 hours in a fixed week (Monday 00:00 to Sunday 24:00); fortnightly: 90 hours in two fixed weeks together.
 * Not checked: daily and weekly rest, working time, vehicles outside these rules (GB domestic rules), journeys where another rule
 * applies, derogations, crews, ferries and trains.
 *
 * Choices made so that nothing is flagged for something that cannot be seen:
 * - only time the card says was a break or rest counts as a break. Availability and other work do not;
 * - time that is not known, and days with no record, may have been a break or a rest, so they end a driving period instead of carrying
 *   it on: a stretch is never flagged because of time that cannot be seen;
 * - a daily rest, for the day's driving total, is any rest of 9 hours or more (a reduced daily rest). The legal day runs from one daily
 *   rest to the next, not midnight to midnight, and a fixed week is taken in UTC, the time the card keeps;
 * - weekly and fortnightly totals add only the driving the card holds, so they can be too low but never too high: they flag nothing
 *   they should not, and are not a clearance when they are under.
 * It has been tried only against cases written from the rules, not against a reference analysis of a real card.
 */

import type { ActivityState, DaySegment } from './card-activity.js';

export type Exceeds = 'continuous_driving' | 'daily_driving';

/** A stretch of driving, or of anything else, and what it breaks if it is driving past a limit. */
export interface FlaggedSegment extends DaySegment {
  /** Which limits this stretch of driving is past. Empty for anything that is not. */
  readonly exceeds: readonly Exceeds[];
}

export type FindingKind =
  'continuous_driving' | 'daily_driving' | 'weekly_driving' | 'fortnightly_driving';

/** One possible infringement. */
export interface Finding {
  readonly kind: FindingKind;
  /** The day (UTC) it starts on: where driving went past the limit, or the Monday of the week or the first week of the two. */
  readonly date: string;
  /** The minute of that day where driving went past the limit; 0 for a week. */
  readonly minute: number;
  /** How much driving there was: in the stretch without a break, between daily rests, in the week, or in the two weeks. */
  readonly minutes: number;
  readonly limitMinutes: number;
}

/** The driving the card holds for one fixed week. */
export interface WeekTotal {
  /** The Monday, `YYYY-MM-DD`. */
  readonly weekStart: string;
  readonly drivingMinutes: number;
  /** How many of the week's seven days the card has a record for. */
  readonly daysWithRecords: number;
}

export interface DrivingCheck {
  /** The days given, as stretches of time with the driving past a limit marked. A day that did not read has none. */
  readonly days: ReadonlyMap<string, readonly FlaggedSegment[]>;
  readonly findings: readonly Finding[];
  readonly weeks: readonly WeekTotal[];
}

/** A day as the check takes it: `undefined` segments means the day did not read cleanly. */
export interface RuleDay {
  readonly date: string;
  readonly segments: readonly DaySegment[] | undefined;
}

export const LIMITS = {
  continuousDrivingMinutes: 270,
  breakMinutes: 45,
  splitFirstBreakMinutes: 15,
  splitSecondBreakMinutes: 30,
  dailyDrivingMinutes: 540,
  extendedDailyDrivingMinutes: 600,
  extendedDaysPerWeek: 2,
  dailyRestMinutes: 540,
  weeklyDrivingMinutes: 3360,
  fortnightlyDrivingMinutes: 5400,
} as const;

const DAY = 1440;
const DAY_MS = 86_400_000;
const dayNumber = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
const dateOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** The Monday on or before the day (1 January 1970 was a Thursday). */
const mondayOf = (day: number): number => day - ((day + 3) % 7);

interface Interval {
  /** Minutes since the start of 1 January 1970 (UTC). */
  readonly start: number;
  readonly end: number;
  readonly state: ActivityState;
}
interface Range {
  readonly start: number;
  readonly end: number;
}
interface Excess extends Range {
  readonly kind: Exceeds;
}
const length = (i: Range): number => i.end - i.start;
const where = (minute: number): { date: string; minute: number } => ({
  date: dateOf(Math.floor(minute / DAY)),
  minute: minute % DAY,
});

/** Every minute from the first day to the last in order: what the card says, and "not known" where it says nothing. */
function timeline(days: readonly RuleDay[]): Interval[] {
  const byDate = new Map(days.map((d) => [d.date, d.segments]));
  const dates = days.map((d) => dayNumber(d.date));
  if (dates.length === 0) return [];
  const out: Interval[] = [];
  const push = (start: number, end: number, state: ActivityState): void => {
    if (end <= start) return;
    const last = out.at(-1);
    if (last !== undefined && last.state === state && last.end === start) {
      out[out.length - 1] = { start: last.start, end, state };
    } else {
      out.push({ start, end, state });
    }
  };
  for (let d = Math.min(...dates); d <= Math.max(...dates); d++) {
    const base = d * DAY;
    let cursor = 0;
    for (const s of [...(byDate.get(dateOf(d)) ?? [])].sort((a, b) => a.from - b.from)) {
      push(base + cursor, base + s.from, 'unknown');
      push(base + s.from, base + s.to, s.state);
      cursor = Math.max(cursor, s.to);
    }
    push(base + cursor, base + DAY, 'unknown');
  }
  return out;
}

/** Driving past 4 hours 30 without a break that counts. */
function continuous(timelineOf: readonly Interval[]): { excess: Excess[]; findings: Finding[] } {
  const excess: Excess[] = [];
  const findings: Finding[] = [];
  let driven = 0;
  let firstPartTaken = false;
  let episode: number | undefined;
  const end = (): void => {
    if (episode !== undefined) {
      findings.push({
        kind: 'continuous_driving',
        ...where(episode),
        minutes: driven,
        limitMinutes: LIMITS.continuousDrivingMinutes,
      });
    }
    episode = undefined;
    driven = 0;
    firstPartTaken = false;
  };
  for (const iv of timelineOf) {
    const minutes = length(iv);
    if (iv.state === 'drive') {
      const room = Math.max(0, LIMITS.continuousDrivingMinutes - driven);
      if (minutes > room) {
        excess.push({ start: iv.start + room, end: iv.end, kind: 'continuous_driving' });
        episode ??= iv.start + room;
      }
      driven += minutes;
    } else if (iv.state === 'rest') {
      if (minutes >= LIMITS.breakMinutes) end();
      else if (minutes >= LIMITS.splitSecondBreakMinutes && firstPartTaken) end();
      else if (minutes >= LIMITS.splitFirstBreakMinutes) firstPartTaken = true;
    } else if (iv.state === 'unknown') {
      end();
    }
  }
  end();
  return { excess, findings };
}

/** Driving between daily rests past 9 hours, or 10 hours on the two days a fixed week allows. */
function daily(timelineOf: readonly Interval[]): { excess: Excess[]; findings: Finding[] } {
  const periods: { drives: Interval[]; total: number }[] = [];
  let current: { drives: Interval[]; total: number } = { drives: [], total: 0 };
  for (const iv of timelineOf) {
    if ((iv.state === 'rest' || iv.state === 'unknown') && length(iv) >= LIMITS.dailyRestMinutes) {
      if (current.drives.length > 0) periods.push(current);
      current = { drives: [], total: 0 };
    } else if (iv.state === 'drive') {
      current.drives.push(iv);
      current.total += length(iv);
    }
  }
  if (current.drives.length > 0) periods.push(current);

  const excess: Excess[] = [];
  const findings: Finding[] = [];
  const extended = new Map<number, number>();
  for (const p of periods) {
    if (p.total <= LIMITS.dailyDrivingMinutes) continue;
    const first = p.drives[0] as Interval;
    const week = mondayOf(Math.floor(first.start / DAY));
    const used = extended.get(week) ?? 0;
    let limit: number = LIMITS.dailyDrivingMinutes;
    if (used < LIMITS.extendedDaysPerWeek) {
      extended.set(week, used + 1);
      limit = LIMITS.extendedDailyDrivingMinutes;
    }
    if (p.total <= limit) continue;
    let driven = 0;
    let began: number | undefined;
    for (const iv of p.drives) {
      const room = Math.max(0, limit - driven);
      if (length(iv) > room) {
        excess.push({ start: iv.start + room, end: iv.end, kind: 'daily_driving' });
        began ??= iv.start + room;
      }
      driven += length(iv);
    }
    findings.push({
      kind: 'daily_driving',
      ...where(began as number),
      minutes: p.total,
      limitMinutes: limit,
    });
  }
  return { excess, findings };
}

/** Driving in each fixed week, and the weeks and pairs of weeks that went past 56 and 90 hours. */
function weekly(days: readonly RuleDay[]): { weeks: WeekTotal[]; findings: Finding[] } {
  const totals = new Map<number, { minutes: number; days: number }>();
  for (const d of days) {
    if (d.segments === undefined) continue;
    const week = mondayOf(dayNumber(d.date));
    const t = totals.get(week) ?? { minutes: 0, days: 0 };
    t.days += 1;
    t.minutes += d.segments
      .filter((s) => s.state === 'drive')
      .reduce((n, s) => n + length({ start: s.from, end: s.to }), 0);
    totals.set(week, t);
  }
  const weeks: WeekTotal[] = [...totals.entries()]
    .sort(([a], [b]) => a - b)
    .map(([week, t]) => ({
      weekStart: dateOf(week),
      drivingMinutes: t.minutes,
      daysWithRecords: t.days,
    }));
  const findings: Finding[] = [];
  for (const [week, t] of [...totals.entries()].sort(([a], [b]) => a - b)) {
    if (t.minutes > LIMITS.weeklyDrivingMinutes) {
      findings.push({
        kind: 'weekly_driving',
        date: dateOf(week),
        minute: 0,
        minutes: t.minutes,
        limitMinutes: LIMITS.weeklyDrivingMinutes,
      });
    }
    const next = totals.get(week + 7);
    if (next !== undefined && t.minutes + next.minutes > LIMITS.fortnightlyDrivingMinutes) {
      findings.push({
        kind: 'fortnightly_driving',
        date: dateOf(week),
        minute: 0,
        minutes: t.minutes + next.minutes,
        limitMinutes: LIMITS.fortnightlyDrivingMinutes,
      });
    }
  }
  return { weeks, findings };
}

/** The day's stretches, with each piece of driving that is past a limit cut out and marked. */
function mark(day: RuleDay, excess: readonly Excess[]): FlaggedSegment[] {
  const base = dayNumber(day.date) * DAY;
  const out: FlaggedSegment[] = [];
  for (const s of day.segments ?? []) {
    if (s.state !== 'drive') {
      out.push({ ...s, exceeds: [] });
      continue;
    }
    const start = base + s.from;
    const end = base + s.to;
    const inside = excess.filter((e) => e.start < end && e.end > start);
    const cuts = [
      ...new Set([
        start,
        end,
        ...inside.flatMap((e) => [e.start, e.end]).filter((m) => m > start && m < end),
      ]),
    ].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const from = cuts[i] as number;
      const to = cuts[i + 1] as number;
      const kinds = [
        ...new Set(inside.filter((e) => e.start <= from && e.end >= to).map((e) => e.kind)),
      ].sort();
      out.push({
        from: from - base,
        to: to - base,
        state: 'drive',
        manual: s.manual,
        exceeds: kinds,
      });
    }
  }
  return out;
}

/**
 * Checks a run of days, oldest first (any days missing between them count as time not known), and marks the driving past a limit.
 * Give it the days before the ones to show too: a driving period or a week starts before the day it is seen in.
 */
export function checkDrivingTime(days: readonly RuleDay[]): DrivingCheck {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const tl = timeline(sorted);
  const a = continuous(tl);
  const b = daily(tl);
  const w = weekly(sorted);
  const excess = [...a.excess, ...b.excess];
  return {
    days: new Map(
      sorted.filter((d) => d.segments !== undefined).map((d) => [d.date, mark(d, excess)]),
    ),
    findings: [...a.findings, ...b.findings, ...w.findings].sort(
      (x, y) => x.date.localeCompare(y.date) || x.minute - y.minute,
    ),
    weeks: w.weeks,
  };
}
