/**
 * The GB domestic drivers' hours rules for goods vehicles, worked out from a driver's days as the card holds them. It marks possible
 * infringements: from the card file, not the legal record, and never a statement that a driver kept to the rules. These rules replace
 * the assimilated EU ones for a driver set to them, they are not added to them: no 4 hours 30 break, no 9 hour day, no weekly limits and
 * no rest checks, none of which the domestic rules for goods vehicles have.
 *
 * Sources (read 2026-11-29): GOV.UK "GB domestic rules on drivers' hours" (https://www.gov.uk/drivers-hours/gb-domestic-rules), goods
 * vehicles: no more than 10 hours of driving and no more than 11 hours on duty in a working day, the duty limit not applying on a
 * working day when the driver does not drive, with nothing for goods vehicles on breaks, daily rest or weekly rest; and, for what a
 * "working day" is and which parts of the Transport Act 1968 section 96 apply to goods vehicles, the Drivers' Hours (Goods Vehicles)
 * (Modifications) Order 1986 (SI 1986/1459), article 2 (it disapplies section 96(2), (3)(b) and (4) to (6), leaving the driving limit in
 * (1) and the duty limit in (3)(a)) and article 3 (below); the 4 hour week in section 96(7), which the Order keeps for goods vehicles.
 *
 * What is checked:
 * - a working day (the Order, article 2(d)): a period of duty, with any later period that starts within 24 hours of the start of the
 *   first counted in as far as it falls within those 24 hours. It is a 24 hour window from the first minute of duty, not a day from
 *   midnight and not a stretch between rests. The next working day starts at the first duty after that window;
 * - driving in a working day: more than 10 hours is a possible infringement (`domestic_daily_driving`, and the driving past the limit is
 *   marked on the day);
 * - duty in a working day: more than 11 hours of driving and other work, on a working day with driving in it (`domestic_duty`). Not for
 *   `gb_domestic_light_goods`: the Order, article 3, takes the duty limit away from a driver who only drives goods vehicles of 3.5
 *   tonnes or under for medical, nursing, dental or veterinary work, inspection, cleaning, maintenance, repair, installation or fitting
 *   services, commercial travelling (soliciting orders) or the AA, RAC or RSAC, and the card cannot say whether that is so;
 * - a week (Monday 00:00 to Sunday 24:00, UTC) in which no day has more than 4 hours of driving is exempt from all of it (section
 *   96(7)); a working day is judged only if a week it touches has such a day, or a part of it in one that does (section 96(7) keeps the
 *   limits for a working day that falls partly in a week that is not exempt).
 *
 * Choices made so that nothing is flagged for something that cannot be seen (the same caution as the EU checks):
 * - only driving and other work count as duty. Availability does not, and neither does time not known: so duty is counted low;
 * - a working day starts at the first minute that could be duty (driving, work or availability), and is judged only where that start is
 *   certain. A start is certain after a rest of 24 hours or more that is known all the way, or straight after a working day that was
 *   certain with nothing unknown between. Otherwise (the start of the days given, or after time not known) the window might really have
 *   begun earlier and ended earlier, and we would be counting time that belongs to the next one, so it is not judged until the next
 *   rest of 24 hours. The days at the start of the days given are therefore not judged, and the days given should reach back past a rest;
 * - a week is taken to have a day over 4 hours of driving only where the card shows that on the day in UTC and in the hour's
 *   difference GB midnight makes in summer; a week with days not on the card may be exempt for all we can see, so it is skipped unless a
 *   day we can see is over 4 hours;
 * - a working day at the end of the days given is judged on what is there, which can only be less than the whole.
 *
 * Not checked: driving off the road in agriculture, forestry, quarrying or construction work, which does not count (section 96(9), the
 * Order, article 4) and which the card does not show; a driver who is an owner-driver, whose duty is only driving and work on the vehicle
 * or its load (the card's "other work" may include more, so a duty finding can count work that does not count); working days that are
 * partly under the EU rules; the emergency and other exemptions; the Working Time Regulations. Many vehicles under the domestic rules
 * have no tachograph, so the card may simply not hold those days.
 * It has been tried only against cases written from the rules, not against a reference analysis of a real card.
 */

import type { ActivityState } from './card-activity.js';
import {
  DAY,
  length,
  mondayOf,
  where,
  type Excess,
  type Finding,
  type Interval,
} from './rules-shared.js';

export const DOMESTIC_LIMITS = {
  dailyDrivingMinutes: 600,
  dailyDutyMinutes: 660,
  workingDayMinutes: 1440,
  /** A week whose days have no more than this much driving each is exempt. */
  exemptDayDrivingMinutes: 240,
  /** GB midnight in summer is this long before UTC midnight. */
  summerOffsetMinutes: 60,
} as const;

/** Could be time on duty (driving, work, or availability, which may be). It is what a working day starts from. */
const mayBeOnDuty = (state: ActivityState): boolean =>
  state === 'drive' || state === 'work' || state === 'available';

interface WorkingDay {
  readonly start: number;
  readonly end: number;
  /** The start is known to be where the working day began: the time before it was seen all the way. */
  readonly certain: boolean;
}

const hasUnknown = (timeline: readonly Interval[], from: number, to: number): boolean =>
  timeline.some((iv) => iv.state === 'unknown' && iv.start < to && iv.end > from);

/** The 24 hour windows from the start of duty, in order, and whether each is known to start where it does. */
function workingDays(timeline: readonly Interval[]): WorkingDay[] {
  const out: WorkingDay[] = [];
  let windowEnd = Number.NEGATIVE_INFINITY;
  let previousCertain: boolean = false;
  for (const [i, iv] of timeline.entries()) {
    if (!mayBeOnDuty(iv.state)) continue;
    // A stretch of duty can run through more than one window.
    while (iv.end > windowEnd) {
      const start = Math.max(iv.start, windowEnd);
      const before = timeline[i - 1];
      const afterRest =
        start === iv.start &&
        before !== undefined &&
        before.state === 'rest' &&
        length(before) >= DAY;
      const straightOn: boolean =
        previousCertain && Number.isFinite(windowEnd) && !hasUnknown(timeline, windowEnd, start);
      const certain: boolean = afterRest || straightOn;
      out.push({ start, end: start + DOMESTIC_LIMITS.workingDayMinutes, certain });
      windowEnd = start + DOMESTIC_LIMITS.workingDayMinutes;
      previousCertain = certain;
    }
  }
  return out;
}

/** Minutes of driving in each calendar day, the days starting `offset` minutes before UTC midnight (0, or one hour for GB summer). */
function drivingByDay(timeline: readonly Interval[], offset: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const iv of timeline) {
    if (iv.state !== 'drive') continue;
    let at = iv.start + offset;
    const end = iv.end + offset;
    while (at < end) {
      const day = Math.floor(at / DAY);
      const next = Math.min(end, (day + 1) * DAY);
      out.set(day, (out.get(day) ?? 0) + (next - at));
      at = next;
    }
  }
  return out;
}

/** The Mondays of the weeks that have a day on which driving is certainly over 4 hours. */
function weeksOverFourHours(timeline: readonly Interval[]): Set<number> {
  const utc = drivingByDay(timeline, 0);
  const summer = drivingByDay(timeline, DOMESTIC_LIMITS.summerOffsetMinutes);
  const weeks = new Set<number>();
  for (const [day, minutes] of utc) {
    const least = Math.min(minutes, summer.get(day) ?? 0);
    if (least > DOMESTIC_LIMITS.exemptDayDrivingMinutes) weeks.add(mondayOf(day));
  }
  return weeks;
}

/**
 * How a working day was dealt with: `judged` against the limits; `exempt` because no day of its week is certainly over 4 hours of
 * driving; `not_judged` because its start is not known (see the header), so a result without findings may be a result without a check.
 */
export type WorkingDayStatus = 'judged' | 'exempt' | 'not_judged';

/** A working day with some driving or other work in it, by the day (UTC) it starts on. */
export interface WorkingDayResult {
  readonly date: string;
  readonly status: WorkingDayStatus;
}

/**
 * Driving past 10 hours, and (unless `dutyLimit` is off) duty past 11 hours, in each working day, for the weeks that are not exempt.
 * `timeline` is every minute of the days given, as `timeline()` makes it.
 */
export function domesticDays(
  timeline: readonly Interval[],
  dutyLimit: boolean,
): { excess: Excess[]; findings: Finding[]; workingDays: WorkingDayResult[] } {
  const excess: Excess[] = [];
  const findings: Finding[] = [];
  const results: WorkingDayResult[] = [];
  const last = timeline.at(-1);
  if (last === undefined) return { excess, findings, workingDays: results };
  const busyWeeks = weeksOverFourHours(timeline);

  for (const day of workingDays(timeline)) {
    // A window with nothing but availability in it is not a working day to judge or to count.
    const worked = timeline.some(
      (iv) =>
        (iv.state === 'drive' || iv.state === 'work') && iv.start < day.end && iv.end > day.start,
    );
    if (!worked) continue;
    const date = where(day.start).date;
    if (!day.certain) {
      results.push({ date, status: 'not_judged' });
      continue;
    }
    const seenTo = Math.min(day.end, last.end);
    const touched = new Set([
      mondayOf(Math.floor(day.start / DAY)),
      mondayOf(Math.floor((seenTo - 1) / DAY)),
    ]);
    if (![...touched].some((week) => busyWeeks.has(week))) {
      results.push({ date, status: 'exempt' });
      continue;
    }
    results.push({ date, status: 'judged' });

    let driven = 0;
    let duty = 0;
    let drivingOver: number | undefined;
    let dutyOver: number | undefined;
    const past: Excess[] = [];
    for (const iv of timeline) {
      const from = Math.max(iv.start, day.start);
      const to = Math.min(iv.end, day.end);
      if (to <= from) continue;
      const minutes = to - from;
      if (iv.state === 'drive') {
        const room = Math.max(0, DOMESTIC_LIMITS.dailyDrivingMinutes - driven);
        if (minutes > room) {
          past.push({ start: from + room, end: to, kind: 'daily_driving' });
          drivingOver ??= from + room;
        }
        driven += minutes;
      }
      if (iv.state === 'drive' || iv.state === 'work') {
        const room = Math.max(0, DOMESTIC_LIMITS.dailyDutyMinutes - duty);
        if (minutes > room) dutyOver ??= from + room;
        duty += minutes;
      }
    }
    if (drivingOver !== undefined) {
      excess.push(...past);
      findings.push({
        kind: 'domestic_daily_driving',
        ...where(drivingOver),
        minutes: driven,
        limitMinutes: DOMESTIC_LIMITS.dailyDrivingMinutes,
      });
    }
    // The duty limit does not apply on a working day without driving.
    if (dutyLimit && dutyOver !== undefined && driven > 0) {
      findings.push({
        kind: 'domestic_duty',
        ...where(dutyOver),
        minutes: duty,
        limitMinutes: DOMESTIC_LIMITS.dailyDutyMinutes,
      });
    }
  }
  return { excess, findings, workingDays: results };
}
