import { describe, expect, it } from 'vitest';
import type { ActivityState, DaySegment } from './card-activity.js';
import { checkDrivingTime, type RuleDay } from './driving-rules.js';

const seg = (from: number, to: number, state: ActivityState): DaySegment => ({
  from,
  to,
  state,
  manual: false,
});
const day = (date: string, ...segments: DaySegment[]): RuleDay => ({ date, segments });

/** A day of consecutive stretches from midnight: `[state, minutes]` pairs, the rest of the day resting. */
function build(date: string, ...parts: [ActivityState, number][]): RuleDay {
  const segments: DaySegment[] = [];
  let at = 0;
  for (const [state, minutes] of parts) {
    segments.push(seg(at, at + minutes, state));
    at += minutes;
  }
  if (at < 1440) segments.push(seg(at, 1440, 'rest'));
  return day(date, ...segments);
}

const kinds = (days: RuleDay[]) => checkDrivingTime(days).findings.map((f) => f.kind);

describe('continuous driving', () => {
  it('lets 4 hours 30 stand and flags the minute after it', () => {
    expect(kinds([build('2026-11-02', ['rest', 480], ['drive', 270])])).toEqual([]);
    const over = checkDrivingTime([build('2026-11-02', ['rest', 480], ['drive', 271])]);
    expect(over.findings).toEqual([
      {
        kind: 'continuous_driving',
        date: '2026-11-02',
        minute: 480 + 270,
        minutes: 271,
        limitMinutes: 270,
      },
    ]);
    // The minute past the limit is marked on the day, and only it.
    expect(over.days.get('2026-11-02')?.filter((s) => s.exceeds.length > 0)).toEqual([
      { from: 750, to: 751, state: 'drive', manual: false, exceeds: ['continuous_driving'] },
    ]);
  });

  it('is reset by a break of 45 minutes, and not by 44', () => {
    expect(
      kinds([build('2026-11-02', ['rest', 360], ['drive', 270], ['rest', 45], ['drive', 270])]),
    ).toEqual([]);
    expect(
      kinds([build('2026-11-02', ['rest', 360], ['drive', 270], ['rest', 44], ['drive', 10])]),
    ).toEqual(['continuous_driving']);
  });

  it('is reset by a break of 15 and then 30, but not by 30 and then 15, or by two of 15', () => {
    const run = (first: number, second: number) =>
      kinds([
        build(
          '2026-11-02',
          ['rest', 360],
          ['drive', 150],
          ['rest', first],
          ['drive', 60],
          ['rest', second],
          ['drive', 270],
        ),
      ]);
    expect(run(15, 30)).toEqual([]);
    expect(run(30, 15)).toEqual(['continuous_driving']);
    expect(run(15, 15)).toEqual(['continuous_driving']);
  });

  it('counts the driving either side of the two parts of a split break together', () => {
    // 150 + 120 = 270 before the break is complete: fine. 150 + 121 is one minute over, before the 30 minutes.
    const split = (second: number) =>
      kinds([
        build(
          '2026-11-02',
          ['rest', 360],
          ['drive', 150],
          ['rest', 15],
          ['drive', second],
          ['rest', 30],
        ),
      ]);
    expect(split(120)).toEqual([]);
    expect(split(121)).toEqual(['continuous_driving']);
  });

  it('is not reset by other work or by availability, which are not a break', () => {
    expect(
      kinds([
        build(
          '2026-11-02',
          ['rest', 360],
          ['drive', 200],
          ['work', 60],
          ['available', 60],
          ['drive', 80],
        ),
      ]),
    ).toEqual(['continuous_driving']);
  });

  it('is not carried across time that is not known, which may have been a break', () => {
    const unknownBreak: RuleDay = day(
      '2026-11-02',
      seg(0, 360, 'rest'),
      seg(360, 630, 'drive'),
      seg(630, 640, 'unknown'),
      seg(640, 890, 'drive'),
      seg(890, 1440, 'rest'),
    );
    expect(kinds([unknownBreak])).toEqual([]);
  });

  it('joins a rest that runs over midnight, and carries driving over it when the rest is short', () => {
    // Driving to midnight, 30 minutes of rest either side of it (a break of 45 would need it all), then more driving.
    const a = day(
      '2026-11-02',
      seg(0, 1170, 'rest'),
      seg(1170, 1425, 'drive'),
      seg(1425, 1440, 'rest'),
    );
    const b = day('2026-11-03', seg(0, 30, 'rest'), seg(30, 300, 'drive'), seg(300, 1440, 'rest'));
    // 255 driven, then 15 + 30 rest (a 15 then a 30 split across midnight is one 45), then 270: no breach.
    expect(kinds([a, b])).toEqual([]);
    const c = day('2026-11-03', seg(0, 20, 'rest'), seg(20, 300, 'drive'), seg(300, 1440, 'rest'));
    // 35 minutes of rest across midnight is not enough: 255 + 280 driving with no break that counts.
    expect(kinds([a, c])).toEqual(['continuous_driving']);
  });
});

describe('daily driving', () => {
  const longDay = (date: string, minutes: number): RuleDay =>
    // Driving in blocks of 4 hours with 45 minutes between, so only the daily limit can be broken.
    build(
      date,
      ['rest', 300],
      ['drive', Math.min(minutes, 240)],
      ['rest', 45],
      ['drive', Math.min(Math.max(minutes - 240, 0), 240)],
      ['rest', 45],
      ['drive', Math.max(minutes - 480, 0)],
    );

  it('lets 9 hours stand, and 10 hours twice in a fixed week', () => {
    expect(kinds([longDay('2026-11-02', 540)])).toEqual([]);
    expect(kinds([longDay('2026-11-02', 600), longDay('2026-11-03', 600)])).toEqual([]);
  });

  it('flags the third long day of a fixed week, and any day past 10 hours', () => {
    const third = checkDrivingTime([
      longDay('2026-11-02', 600),
      longDay('2026-11-03', 590),
      longDay('2026-11-04', 560),
    ]);
    expect(third.findings.map((f) => [f.kind, f.date, f.minutes, f.limitMinutes])).toEqual([
      ['daily_driving', '2026-11-04', 560, 540],
    ]);
    expect(kinds([longDay('2026-11-02', 601)])).toEqual(['daily_driving']);
  });

  it('starts the count of long days again on the Monday', () => {
    expect(
      kinds([
        longDay('2026-11-07', 600), // Saturday
        longDay('2026-11-08', 600), // Sunday
        longDay('2026-11-09', 600), // Monday: a new fixed week
        longDay('2026-11-10', 600),
      ]),
    ).toEqual([]);
  });

  it('marks the driving past the limit on the bar', () => {
    const r = checkDrivingTime([
      longDay('2026-11-02', 560),
      longDay('2026-11-03', 560),
      longDay('2026-11-04', 560),
    ]);
    const flagged =
      r.days.get('2026-11-04')?.filter((s) => s.exceeds.includes('daily_driving')) ?? [];
    expect(flagged.reduce((n, s) => n + (s.to - s.from), 0)).toBe(20);
  });

  it('counts the driving between rests of 9 hours or more, not midnight to midnight', () => {
    // 5 hours before midnight and 5 after, with only a short rest between: one 10 hour period, so one of the two long days.
    const a = day(
      '2026-11-02',
      seg(0, 1000, 'rest'),
      seg(1000, 1140, 'drive'),
      seg(1140, 1185, 'rest'),
      seg(1185, 1440, 'drive'),
    );
    const b = day('2026-11-03', seg(0, 45, 'rest'), seg(45, 285, 'drive'), seg(285, 1440, 'rest'));
    // 140 + 255 + 240 = 635 minutes: over 10 hours.
    expect(kinds([a, b])).toEqual(['daily_driving']);
  });

  it('is not carried across time that is not known for 9 hours or more, but is across a rest that is too short', () => {
    // 8 hours of driving one evening, and 4 hours the next morning, each with a 45 minute break in it.
    const evening = day(
      '2026-11-02',
      seg(0, 660, 'rest'),
      seg(660, 900, 'drive'),
      seg(900, 945, 'rest'),
      seg(945, 1185, 'drive'),
      seg(1185, 1260, 'rest'),
      seg(1260, 1440, 'work'),
    );
    const morning = (before: ActivityState, minutes: number) =>
      day(
        '2026-11-03',
        seg(0, minutes, before),
        seg(minutes, minutes + 240, 'drive'),
        seg(minutes + 240, 1440, 'rest'),
      );
    expect(kinds([evening, morning('unknown', 600)])).toEqual([]);
    expect(kinds([evening, morning('rest', 480)])).toEqual(['daily_driving']);
    expect(kinds([evening, morning('rest', 600)])).toEqual([]);
  });
});

describe('weekly and fortnightly driving', () => {
  /** Seven days Monday to Sunday with the same driving each. */
  const week = (monday: string, minutesEach: number): RuleDay[] => {
    const start = Date.parse(`${monday}T00:00:00Z`);
    return Array.from({ length: 7 }, (_, i) =>
      build(
        new Date(start + i * 86_400_000).toISOString().slice(0, 10),
        ['rest', 360],
        ['drive', minutesEach],
      ),
    );
  };

  it('flags a week past 56 hours and shows what each week held', () => {
    // Seven days of 8 hours 5: 3395 minutes. (One block each, so these also break the continuous limit; look only at the week.)
    const r = checkDrivingTime(week('2026-11-02', 485));
    expect(r.findings.filter((f) => f.kind === 'weekly_driving')).toEqual([
      { kind: 'weekly_driving', date: '2026-11-02', minute: 0, minutes: 3395, limitMinutes: 3360 },
    ]);
    expect(r.weeks).toEqual([
      { weekStart: '2026-11-02', drivingMinutes: 3395, daysWithRecords: 7 },
    ]);
  });

  it('lets exactly 56 hours stand', () => {
    expect(
      checkDrivingTime(week('2026-11-02', 480)).findings.filter((f) => f.kind === 'weekly_driving'),
    ).toEqual([]);
  });

  it('flags two weeks past 90 hours together, though each is under 56', () => {
    const r = checkDrivingTime([...week('2026-11-02', 405), ...week('2026-11-09', 405)]);
    // 405 * 7 = 2835 a week; two of them 5670: over 5400, each under 3360.
    expect(r.findings.filter((f) => f.kind === 'fortnightly_driving')).toEqual([
      {
        kind: 'fortnightly_driving',
        date: '2026-11-02',
        minute: 0,
        minutes: 5670,
        limitMinutes: 5400,
      },
    ]);
    expect(r.findings.some((f) => f.kind === 'weekly_driving')).toBe(false);
  });

  it('counts only the days there are, so a week with days missing is never over for want of them', () => {
    const r = checkDrivingTime(week('2026-11-02', 480).slice(0, 5));
    expect(r.weeks).toEqual([
      { weekStart: '2026-11-02', drivingMinutes: 2400, daysWithRecords: 5 },
    ]);
  });
});

describe('the days as marked', () => {
  it('leaves days that are fine as they were, with nothing marked', () => {
    const r = checkDrivingTime([
      build('2026-11-02', ['rest', 480], ['drive', 200], ['rest', 45], ['drive', 200]),
    ]);
    expect(r.findings).toEqual([]);
    expect(r.days.get('2026-11-02')?.every((s) => s.exceeds.length === 0)).toBe(true);
  });

  it('marks a piece of driving past both limits with both, and keeps the pieces whole', () => {
    // 12 hours of driving with no break: past 4h30 from the 4h30 mark, and past 10 hours from the 10 hour mark.
    const r = checkDrivingTime([build('2026-11-02', ['rest', 360], ['drive', 720])]);
    const pieces = r.days.get('2026-11-02') ?? [];
    expect(pieces.filter((s) => s.state === 'drive').map((s) => [s.from, s.to, s.exceeds])).toEqual(
      [
        [360, 630, []],
        [630, 960, ['continuous_driving']],
        [960, 1080, ['continuous_driving', 'daily_driving']],
      ],
    );
    expect(r.findings.map((f) => f.kind).sort()).toEqual(['continuous_driving', 'daily_driving']);
  });

  it('does not mark a day that did not read, and treats it as time not known', () => {
    const r = checkDrivingTime([
      build('2026-11-02', ['rest', 360], ['drive', 250]),
      { date: '2026-11-03', segments: undefined },
      build('2026-11-04', ['rest', 360], ['drive', 250]),
    ]);
    expect(r.findings).toEqual([]);
    expect([...r.days.keys()]).toEqual(['2026-11-02', '2026-11-04']);
  });

  it('copes with no days at all', () => {
    expect(checkDrivingTime([])).toEqual({ days: new Map(), findings: [], weeks: [] });
  });
});
