/**
 * What the rule sets have in common: a driver's days laid end to end as stretches of time, and the shapes both sets of checks hand
 * back. The checks themselves are in `driving-rules.ts` (the assimilated EU rules) and `domestic-rules.ts` (GB domestic).
 */

import type { ActivityState, DaySegment } from './card-activity.js';

/**
 * Which set of drivers' hours rules a driver is checked against. `assimilated` is the one GOV.UK gives for most goods vehicles over
 * 3.5 tonnes, and the default. `gb_domestic` is the GB domestic code for goods vehicles that are exempt from it (10 hours of driving and
 * 11 hours of duty in a working day). `gb_domestic_light_goods` is the same without the duty limit, which does not apply to a driver of
 * a goods vehicle of 3.5 tonnes or under used for certain kinds of work (the Drivers' Hours (Goods Vehicles) (Modifications) Order 1986,
 * article 3).
 */
export type RuleSet = 'assimilated' | 'gb_domestic' | 'gb_domestic_light_goods';

export const DEFAULT_RULE_SET: RuleSet = 'assimilated';

/** The limits a stretch of driving can be past, as they are marked on the day. Domestic driving past 10 hours is `daily_driving`. */
export type Exceeds = 'continuous_driving' | 'daily_driving';

export type FindingKind =
  | 'continuous_driving'
  | 'daily_driving'
  | 'weekly_driving'
  | 'fortnightly_driving'
  | 'daily_rest'
  | 'reduced_daily_rests'
  | 'weekly_rest'
  | 'domestic_daily_driving'
  | 'domestic_duty';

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
   * the end of the last weekly rest, and for `reduced_daily_rests` how many reduced rests there have been (a count, not minutes). For
   * the domestic kinds, the driving (`domestic_daily_driving`) or the time on duty (`domestic_duty`) in the working day.
   */
  readonly minutes: number;
  readonly limitMinutes: number;
}

/** A day as the check takes it: `undefined` segments means the day did not read cleanly. */
export interface RuleDay {
  readonly date: string;
  readonly segments: readonly DaySegment[] | undefined;
}

export const DAY = 1440;
const DAY_MS = 86_400_000;
export const dayNumber = (date: string): number =>
  Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
export const dateOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** The Monday on or before the day (1 January 1970 was a Thursday). */
export const mondayOf = (day: number): number => day - ((day + 3) % 7);

export interface Interval {
  /** Minutes since the start of 1 January 1970 (UTC). */
  readonly start: number;
  readonly end: number;
  readonly state: ActivityState;
}
export interface Range {
  readonly start: number;
  readonly end: number;
}
export interface Excess extends Range {
  readonly kind: Exceeds;
}
export const length = (i: Range): number => i.end - i.start;
export const where = (minute: number): { date: string; minute: number } => ({
  date: dateOf(Math.floor(minute / DAY)),
  minute: minute % DAY,
});

/** Every minute from the first day to the last in order: what the card says, and "not known" where it says nothing. */
export function timeline(days: readonly RuleDay[]): Interval[] {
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
