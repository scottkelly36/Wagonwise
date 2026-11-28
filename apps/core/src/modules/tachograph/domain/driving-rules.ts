/**
 * Driving time against the limits, worked out from a driver's days as the card holds them. It marks possible infringements: from the
 * card file, not the legal record, and never a statement that a driver kept to the rules.
 *
 * What is checked (the assimilated EU drivers' hours rules, which GOV.UK gives for most goods vehicles over 3.5 tonnes, checked against
 * its "Assimilated and AETR rules on drivers' hours" guidance on 2026-11-28):
 * - continuous driving: after 4 hours 30 of driving a break of 45 minutes, or one of at least 15 minutes followed by one of at least 30;
 * - daily driving: 9 hours between daily rests, 10 hours twice in a fixed week;
 * - weekly driving: 56 hours in a fixed week (Monday 00:00 to Sunday 24:00); fortnightly: 90 hours in two fixed weeks together;
 * - daily rest (guidance 1.5): a rest of at least 9 hours, or 3 hours and then 9, in each 24 hours after the end of the last daily or
 *   weekly rest, the part of a rest inside the 24 hours being what counts;
 * - reduced daily rests (1.5): no more than 3 daily rests under 11 hours between weekly rests;
 * - weekly rest (1.6): a rest of 24 hours or more must start no later than six 24-hour periods after the last one ended.
 * Not checked: whether a weekly rest was long enough (45 hours, or 24 with the rest made up by the end of the third week after),
 * two reduced weekly rests together, working time, vehicles outside these rules (GB domestic rules), journeys where another rule
 * applies (AETR, international carriage), derogations, and whether a rest was on a ferry or train (the card holds that as a condition
 * this does not read; see the choice below).
 *
 * Choices made so that nothing is flagged for something that cannot be seen:
 * - only time the card says was a break or rest counts as a break. Availability and other work do not;
 * - time that is not known, and days with no record, may have been a break or a rest, so they end a driving period instead of carrying
 *   it on: a stretch is never flagged because of time that cannot be seen;
 * - a daily rest, for the day's driving total, is any rest of 9 hours or more (a reduced daily rest). The legal day runs from one daily
 *   rest to the next, not midnight to midnight, and a fixed week is taken in UTC, the time the card keeps;
 * - weekly and fortnightly totals add only the driving the card holds, so they can be too low but never too high: they flag nothing
 *   they should not, and are not a clearance when they are under.
 *
 * The rest checks turn the driving checks' caution round. Driving is flagged only on driving the card shows; a rest that is missing is
 * flagged on the absence of a rest, and time not known could have been that rest. So for rest:
 * - rest and time not known are joined into one stretch that may have been a rest, and every rest is judged on that: the end of such a
 *   stretch starts the next 24 hours or six days (the latest start there could be, so the latest deadline), and unknown time counts
 *   towards the rest that is looked for;
 * - a rest counts as reduced only if it is certainly a rest the whole way (no unknown time in it) and between 9 and 11 hours, with no
 *   other rest of 3 hours or more since the one before (it might have been the first part of a split rest, which is a regular rest);
 * - the start and the end of the days given are treated as the edge of what can be seen: a period is judged only where the card holds all
 *   of it, so the days at either end can miss an infringement but cannot invent one;
 * - nothing is judged for time with a crew (two drivers), whose rest rules differ (a daily rest within 30 hours, not 24);
 * - a rest on a ferry or train may be interrupted at most twice, for an hour in all, to drive on or off, and the card records that
 *   driving like any other. The card does not say a rest was on a ferry or train, so rests split by up to two stretches of 60 minutes
 *   in all are joined: it can only hide a flag, never add one, and a driver who is not on a ferry is given the same benefit.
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
  | 'continuous_driving'
  | 'daily_driving'
  | 'weekly_driving'
  | 'fortnightly_driving'
  | 'daily_rest'
  | 'reduced_daily_rests'
  | 'weekly_rest';

/** One possible infringement. */
export interface Finding {
  readonly kind: FindingKind;
  /** The day (UTC) it starts on: where driving went past the limit, or the Monday of the week or the first week of the two. */
  readonly date: string;
  /** The minute of that day where driving went past the limit; 0 for a week. For rests: where the 24 hours began, the reduced rest began, or the six days ended. */
  readonly minute: number;
  /**
   * How much driving there was: in the stretch without a break, between daily rests, in the week, or in the two weeks. For
   * `daily_rest` the longest rest that could be seen in the 24 hours (time not known included), for `weekly_rest` the time seen from
   * the end of the last weekly rest, and for `reduced_daily_rests` how many reduced rests there have been (a count, not minutes).
   */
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
  regularDailyRestMinutes: 660,
  splitFirstRestMinutes: 180,
  reducedDailyRestsBetweenWeekly: 3,
  weeklyRestMinutes: 1440,
  weeklyRestStartMinutes: 8640,
  ferryInterruptions: 2,
  ferryInterruptionMinutes: 60,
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

/** A stretch of rest and time not known, joined: it may have been one rest. */
interface Run extends Range {
  /** Nothing in it is time not known, and it is not at the edge of the days seen: it was certainly a rest all the way. */
  readonly certain: boolean;
  readonly edgeStart: boolean;
  readonly edgeEnd: boolean;
}

function restRuns(timelineOf: readonly Interval[]): { runs: Run[]; dataEnd: number } {
  const first = timelineOf[0];
  const last = timelineOf.at(-1);
  if (first === undefined || last === undefined) return { runs: [], dataEnd: 0 };
  const runs: Run[] = [];
  let current: { start: number; end: number; certain: boolean } | undefined;
  const close = (): void => {
    if (current === undefined) return;
    const edgeStart = current.start === first.start;
    const edgeEnd = current.end === last.end;
    runs.push({
      ...current,
      certain: current.certain && !edgeStart && !edgeEnd,
      edgeStart,
      edgeEnd,
    });
    current = undefined;
  };
  for (const iv of timelineOf) {
    if (iv.state === 'rest' || iv.state === 'unknown') {
      current = {
        start: current?.start ?? iv.start,
        end: iv.end,
        certain: (current?.certain ?? true) && iv.state === 'rest',
      };
    } else {
      close();
    }
  }
  close();
  return { runs: joinInterrupted(runs), dataEnd: last.end };
}

/**
 * Rests split by at most two stretches of 60 minutes in all are one rest: the interruptions a ferry or train allows. Joining only makes
 * rests longer, so it can hide a flag and never add one.
 */
function joinInterrupted(runs: readonly Run[]): Run[] {
  const out: Run[] = [];
  let interruptions = 0;
  let interrupted = 0;
  for (const run of runs) {
    const before = out.at(-1);
    const gap = before === undefined ? Number.POSITIVE_INFINITY : run.start - before.end;
    if (
      before !== undefined &&
      interruptions < LIMITS.ferryInterruptions &&
      interrupted + gap <= LIMITS.ferryInterruptionMinutes
    ) {
      interruptions += 1;
      interrupted += gap;
      out[out.length - 1] = {
        start: before.start,
        end: run.end,
        certain: before.certain && run.certain,
        edgeStart: before.edgeStart,
        edgeEnd: run.edgeEnd,
      };
    } else {
      interruptions = 0;
      interrupted = 0;
      out.push(run);
    }
  }
  return out;
}

/** The minutes of the days given that were with a crew of two drivers. */
function crewRanges(days: readonly RuleDay[]): Range[] {
  const out: Range[] = [];
  for (const d of days) {
    const base = dayNumber(d.date) * DAY;
    for (const s of d.segments ?? []) {
      if (s.crew === true) out.push({ start: base + s.from, end: base + s.to });
    }
  }
  return out;
}

/** Daily rest within 24 hours, no more than 3 reduced daily rests between weekly rests, and a weekly rest within six days. */
function rest(timelineOf: readonly Interval[], days: readonly RuleDay[]): Finding[] {
  const { runs, dataEnd } = restRuns(timelineOf);
  const crew = crewRanges(days);
  const withCrew = (start: number, end: number): boolean =>
    crew.some((c) => c.start < end && c.end > start);
  const findings: Finding[] = [];

  // A daily rest in the 24 hours after each daily or weekly rest. Only the part of a rest inside the 24 hours counts.
  for (const anchor of runs) {
    if (length(anchor) < LIMITS.dailyRestMinutes || anchor.edgeEnd) continue;
    const windowEnd = anchor.end + DAY;
    if (windowEnd > dataEnd || withCrew(anchor.end, windowEnd)) continue;
    let best = 0;
    for (const r of runs) {
      if (r.start >= anchor.end && r.start < windowEnd) {
        best = Math.max(best, Math.min(r.end, windowEnd) - r.start);
      }
    }
    if (best >= LIMITS.dailyRestMinutes) continue;
    findings.push({
      kind: 'daily_rest',
      ...where(anchor.end),
      minutes: best,
      limitMinutes: LIMITS.dailyRestMinutes,
    });
  }

  // A weekly rest (24 hours or more) must start within six 24-hour periods of the end of the last. A stretch at the end of the days
  // may go on past what is seen, so it counts whatever its length so far.
  const weeklyRests = runs.filter((r) => length(r) >= LIMITS.weeklyRestMinutes || r.edgeEnd);
  for (const anchor of runs) {
    if (length(anchor) < LIMITS.weeklyRestMinutes || anchor.edgeEnd) continue;
    const deadline = anchor.end + LIMITS.weeklyRestStartMinutes;
    if (deadline > dataEnd) continue;
    const next = weeklyRests.find((r) => r.start > anchor.end);
    if (next !== undefined && next.start <= deadline) continue;
    findings.push({
      kind: 'weekly_rest',
      ...where(deadline),
      minutes: (next?.start ?? dataEnd) - anchor.end,
      limitMinutes: LIMITS.weeklyRestStartMinutes,
    });
  }

  // More than 3 reduced daily rests (9 hours to under 11) between weekly rests. Counted only where it is certain: a rest with nothing
  // unknown in it, no other rest of 3 hours or more since the last one (the first part of a split rest, which makes a regular rest),
  // and no crew.
  let reduced = 0;
  let lastNine: number | undefined;
  let splitSeen = false;
  for (const r of runs) {
    if (r.edgeEnd) continue;
    if (length(r) >= LIMITS.weeklyRestMinutes || r.edgeStart) {
      reduced = 0;
      lastNine = length(r) >= LIMITS.dailyRestMinutes ? r.end : undefined;
      splitSeen = false;
    } else if (length(r) >= LIMITS.dailyRestMinutes) {
      // Only the part inside the 24 hours after the last rest counts (Article 8(2)): a rest that began too late for 9 hours to fall
      // inside has already been reported as a missing daily rest, and is not also counted as a reduced one.
      const inside = lastNine === undefined ? 0 : Math.min(r.end, lastNine + DAY) - r.start;
      if (
        r.certain &&
        inside >= LIMITS.dailyRestMinutes &&
        inside < LIMITS.regularDailyRestMinutes &&
        lastNine !== undefined &&
        !splitSeen &&
        !withCrew(lastNine, r.end)
      ) {
        reduced += 1;
        if (reduced > LIMITS.reducedDailyRestsBetweenWeekly) {
          findings.push({
            kind: 'reduced_daily_rests',
            ...where(r.start),
            minutes: reduced,
            limitMinutes: LIMITS.reducedDailyRestsBetweenWeekly,
          });
        }
      }
      lastNine = r.end;
      splitSeen = false;
    } else if (length(r) >= LIMITS.splitFirstRestMinutes) {
      splitSeen = true;
    }
  }
  return findings;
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
  const r = rest(tl, sorted);
  const excess = [...a.excess, ...b.excess];
  return {
    days: new Map(
      sorted.filter((d) => d.segments !== undefined).map((d) => [d.date, mark(d, excess)]),
    ),
    findings: [...a.findings, ...b.findings, ...w.findings, ...r].sort(
      (x, y) => x.date.localeCompare(y.date) || x.minute - y.minute,
    ),
    weeks: w.weeks,
  };
}
