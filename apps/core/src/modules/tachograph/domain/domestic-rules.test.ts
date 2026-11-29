import { describe, expect, it } from 'vitest';
import type { ActivityState, DaySegment } from './card-activity.js';
import { checkDrivingTime, type RuleDay } from './driving-rules.js';

const seg = (from: number, to: number, state: ActivityState): DaySegment => ({
  from,
  to,
  state,
  manual: false,
});
const addDays = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Stretches laid end to end from midnight of `date`, cut into days; the last day is filled out with rest. */
function laid(date: string, ...parts: [ActivityState, number][]): RuleDay[] {
  const all: DaySegment[] = [];
  let at = 0;
  for (const [state, minutes] of parts) {
    all.push(seg(at, at + minutes, state));
    at += minutes;
  }
  const count = Math.ceil(at / 1440);
  if (at < count * 1440) all.push(seg(at, count * 1440, 'rest'));
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(date, i),
    segments: all
      .filter((s) => s.to > i * 1440 && s.from < (i + 1) * 1440)
      .map((s) => ({
        ...s,
        from: Math.max(s.from, i * 1440) - i * 1440,
        to: Math.min(s.to, (i + 1) * 1440) - i * 1440,
      })),
  }));
}

const MONDAY = '2026-11-02';
/** A rest of more than 24 hours known all the way, so the next working day starts where it does for certain. */
const QUIET: [ActivityState, number] = ['rest', 1500];

const domestic = (days: RuleDay[]) => checkDrivingTime(days, 'gb_domestic');
const lightGoods = (days: RuleDay[]) => checkDrivingTime(days, 'gb_domestic_light_goods');

describe('GB domestic driving: 10 hours in a working day', () => {
  it('lets 10 hours stand and flags the minute after it', () => {
    expect(domestic(laid(MONDAY, QUIET, ['drive', 600])).findings).toEqual([]);
    const over = domestic(laid(MONDAY, QUIET, ['drive', 601]));
    // The driving began 01:00 on the second day; the 601st minute is at 11:00.
    expect(over.findings).toEqual([
      {
        kind: 'domestic_daily_driving',
        date: '2026-11-03',
        minute: 60 + 600,
        minutes: 601,
        limitMinutes: 600,
      },
    ]);
    // Only the minute past the limit is marked on the day, as driving past the daily limit.
    expect(over.days.get('2026-11-03')?.filter((s) => s.exceeds.length > 0)).toEqual([
      { from: 660, to: 661, state: 'drive', manual: false, exceeds: ['daily_driving'] },
    ]);
  });

  it('is the same without the duty limit', () => {
    expect(lightGoods(laid(MONDAY, QUIET, ['drive', 601])).findings.map((f) => f.kind)).toEqual([
      'domestic_daily_driving',
    ]);
  });

  it('counts a second shift in as far as it falls in the 24 hours from the start of the first', () => {
    // 06:00 on the second day: 9h 30 of driving, then rest until 05:00 the next day (23 hours after the start), then driving again.
    // The hour of it before 06:00 is in the first working day: 10h 30 of driving, over from 05:30. A calendar day would not show it.
    const shifts = laid(MONDAY, ['rest', 1800], ['drive', 570], ['rest', 810], ['drive', 300]);
    expect(domestic(shifts).findings).toEqual([
      {
        kind: 'domestic_daily_driving',
        date: '2026-11-04',
        minute: 330,
        minutes: 630,
        limitMinutes: 600,
      },
    ]);
    // Start the second shift at 06:00, 24 hours after the first started: two working days, neither over.
    expect(
      domestic(laid(MONDAY, ['rest', 1800], ['drive', 570], ['rest', 870], ['drive', 300]))
        .findings,
    ).toEqual([]);
  });
});

describe('GB domestic duty: 11 hours in a working day', () => {
  const duty = (
    ruleSet: 'gb_domestic' | 'gb_domestic_light_goods',
    ...p: [ActivityState, number][]
  ) => checkDrivingTime(laid(MONDAY, ['rest', 1800], ...p), ruleSet).findings;

  it('flags driving and other work past 11 hours, from the minute it passes it', () => {
    expect(duty('gb_domestic', ['work', 270], ['drive', 390])).toEqual([]);
    // 06:00 on the second day, so 11 hours of duty are used up at 17:00.
    expect(duty('gb_domestic', ['work', 300], ['drive', 390])).toEqual([
      {
        kind: 'domestic_duty',
        date: '2026-11-03',
        minute: 17 * 60,
        minutes: 690,
        limitMinutes: 660,
      },
    ]);
  });

  it('is left out for a goods vehicle of 3.5 tonnes or under on the kinds of work the Order names', () => {
    expect(duty('gb_domestic_light_goods', ['work', 300], ['drive', 390])).toEqual([]);
  });

  it('does not count availability, or time not known', () => {
    expect(duty('gb_domestic', ['available', 120], ['work', 270], ['drive', 390])).toEqual([]);
  });

  it('does not apply on a working day without driving', () => {
    // A working day with 5 hours of driving (so the week is not exempt), then one a day later with 13 hours of work and no driving.
    const week = (tail: [ActivityState, number][]) =>
      laid(MONDAY, ['rest', 1800], ['drive', 300], ['rest', 1140], ['work', 800], ...tail);
    expect(domestic(week([])).findings).toEqual([]);
    // The same day with ten minutes of driving in it: now it does.
    expect(domestic(week([['drive', 10]])).findings.map((f) => f.kind)).toEqual(['domestic_duty']);
  });

  it('does not apply in a week in which no day has more than 4 hours of driving', () => {
    // 240 minutes of work and 230 of driving: 11h 50 of duty on a day with 3h 50 of driving.
    const found = (driving: number) =>
      domestic(laid(MONDAY, ['rest', 1800], ['work', 480], ['drive', driving])).findings.map(
        (f) => f.kind,
      );
    expect(found(230)).toEqual([]);
    expect(found(250)).toEqual(['domestic_duty']);
  });

  it('takes a day to have more than 4 hours of driving only if it does in UTC and with GB summer midnight', () => {
    // Driving from midnight UTC (235 minutes), work after it, and 10 minutes of driving at 23:30. In UTC that day has 245 minutes of
    // driving; with GB summer midnight (23:00 UTC) the last ten minutes fall in the next day, leaving 235.
    const day = (first: number) =>
      domestic(
        laid(MONDAY, ['rest', 1440], ['drive', first], ['work', 700], ['rest', 475], ['drive', 10]),
      ).findings.map((f) => f.kind);
    expect(day(235)).toEqual([]);
    expect(day(250)).toEqual(['domestic_duty']);
  });
});

describe('GB domestic rules replace the EU checks', () => {
  it('flags none of the EU limits: no break after 4 hours 30, and no weekly rest', () => {
    // 6 hours of driving without a break, which the EU rules flag and the domestic rules do not.
    const sixHours = laid(MONDAY, QUIET, ['drive', 360], ['rest', 480], ['drive', 120]);
    expect(checkDrivingTime(sixHours).findings.map((f) => f.kind)).toContain('continuous_driving');
    expect(domestic(sixHours).findings).toEqual([]);
    expect(lightGoods(sixHours).findings).toEqual([]);

    // Eight days of 8 hours of driving and 16 hours off: no rest of 24 hours, and over 56 hours in a week.
    const noWeekly = laid(
      MONDAY,
      QUIET,
      ...Array.from(
        { length: 8 },
        () =>
          [
            ['drive', 480],
            ['rest', 960],
          ] as [ActivityState, number][],
      ).flat(),
    );
    expect(checkDrivingTime(noWeekly).findings.map((f) => f.kind)).toContain('weekly_rest');
    expect(domestic(noWeekly).findings).toEqual([]);
  });

  it('is what a driver gets unless the domestic rules are asked for', () => {
    const sixHours = laid(MONDAY, QUIET, ['drive', 360], ['rest', 480], ['drive', 120]);
    expect(checkDrivingTime(sixHours, 'assimilated')).toEqual(checkDrivingTime(sixHours));
  });

  it('still gives the week totals, and the days as marked', () => {
    const check = domestic(laid(MONDAY, QUIET, ['drive', 300]));
    expect(check.weeks).toEqual([{ weekStart: MONDAY, drivingMinutes: 300, daysWithRecords: 2 }]);
    expect(check.days.get('2026-11-03')?.some((s) => s.state === 'drive')).toBe(true);
  });
});

describe('GB domestic rules: where the start of a working day is not known', () => {
  const long = (rest: [ActivityState, number]) => domestic(laid(MONDAY, rest, ['drive', 700]));

  it('does not judge the first working day of the days given, which may have begun before them', () => {
    expect(domestic(laid(MONDAY, ['drive', 700])).findings).toEqual([]);
    // Nor one after only 10 hours of rest: the window may have started earlier.
    expect(long(['rest', 600]).findings).toEqual([]);
    expect(long(QUIET).findings.map((f) => f.kind)).toEqual([
      'domestic_daily_driving',
      'domestic_duty',
    ]);
  });

  it('does not judge a working day that follows time not known, until a rest of 24 hours has been seen', () => {
    const rest = (date: string): RuleDay => ({ date, segments: [seg(0, 1440, 'rest')] });
    const shift = (date: string, driving: number): RuleDay => ({
      date,
      segments: [
        seg(0, 360, 'rest'),
        seg(360, 360 + driving, 'drive'),
        seg(360 + driving, 1440, 'rest'),
      ],
    });
    // 3 Nov: a working day. 4 Nov: no record, so it may have held duty. 5 Nov: 12 hours of driving.
    const gap = [rest('2026-11-02'), shift('2026-11-03', 300), shift('2026-11-05', 720)];
    expect(domestic(gap).findings).toEqual([]);
    // The same with the 4th known to be rest: the rest after the 3rd's window is long enough to start 5 Nov for certain.
    const known = [
      rest('2026-11-02'),
      shift('2026-11-03', 300),
      rest('2026-11-04'),
      shift('2026-11-05', 720),
    ];
    expect(domestic(known).findings.map((f) => f.kind)).toEqual([
      'domestic_daily_driving',
      'domestic_duty',
    ]);
  });
});

describe('GB domestic rules: what was judged', () => {
  const statuses = (days: RuleDay[]) =>
    domestic(days).workingDays?.map((d) => `${d.date} ${d.status}`);

  it('says which working days were checked, which were in an exempt week and which were not judged', () => {
    // The first working day starts at the start of the days given: not judged. After a rest of 24 hours, a long day is judged.
    expect(statuses(laid(MONDAY, ['drive', 300], ['rest', 1500], ['drive', 300]))).toEqual([
      '2026-11-02 not_judged',
      '2026-11-03 judged',
    ]);
    // A week in which no day is over 4 hours of driving is exempt, so its working days are not checked, and are said not to be.
    expect(statuses(laid(MONDAY, QUIET, ['drive', 200]))).toEqual(['2026-11-03 exempt']);
  });

  it('does not count a stretch of nothing but availability as a working day', () => {
    expect(statuses(laid(MONDAY, QUIET, ['available', 300]))).toEqual([]);
  });

  it('is not given for the EU rules', () => {
    expect(checkDrivingTime(laid(MONDAY, QUIET, ['drive', 300])).workingDays).toBeUndefined();
  });
});
