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

const REST_KINDS = ['daily_rest', 'reduced_daily_rests', 'weekly_rest'];
/** The driving findings only: the rest checks have their own tests below. */
const kinds = (days: RuleDay[]) =>
  checkDrivingTime(days)
    .findings.map((f) => f.kind)
    .filter((k) => !REST_KINDS.includes(k));
const restKinds = (days: RuleDay[]) =>
  checkDrivingTime(days)
    .findings.map((f) => f.kind)
    .filter((k) => REST_KINDS.includes(k));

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

// --- Rest ---------------------------------------------------------------------------------------------------------------------------

const crewSeg = (from: number, to: number, state: ActivityState): DaySegment => ({
  from,
  to,
  state,
  manual: false,
  crew: true,
});

/** Days from a start date, each given as the minutes of one stretch then the rest, from midnight: `[state, from, to]`. */
function days(start: string, ...each: DaySegment[][]): RuleDay[] {
  return each.map((segments, i) => ({
    date: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    segments,
  }));
}
const rest = (from: number, to: number) => seg(from, to, 'rest');
const drive = (from: number, to: number) => seg(from, to, 'drive');
const work = (from: number, to: number) => seg(from, to, 'work');
const unknownTime = (from: number, to: number) => seg(from, to, 'unknown');

/** A working day, midnight to midnight: rest until 06:00, driving and 45 minutes' rest, and rest from 18:00 (a 12 hour rest). */
const ordinary = (): DaySegment[] => [
  rest(0, 360),
  drive(360, 630),
  rest(630, 675),
  drive(675, 900),
  rest(900, 1440),
];

describe('daily rest', () => {
  // Every case starts with a rest of 10 hours (to 10:00 on the 2nd), so the first 24 hours run to 10:00 on the 3rd, and ends with
  // days of rest so that the last window is held in full.
  const start = (): DaySegment[] => [rest(0, 600), work(600, 1440)];
  const restDays = (): DaySegment[][] => [[rest(0, 1440)], [rest(0, 1440)]];
  const rested = (...second: DaySegment[]) =>
    restKinds(days('2026-11-02', start(), second, ...restDays()));

  it('is met by rests of 9 hours or more, each within 24 hours of the last', () => {
    expect(restKinds(days('2026-11-02', ordinary(), ordinary(), ordinary(), ordinary()))).toEqual(
      [],
    );
  });

  it('flags 24 hours with no rest of 9 hours, where they began and the longest rest seen in them', () => {
    // A 2 hour rest from 05:00 to 07:00 on the 3rd, and the next rest only from 20:00, past the 24 hours.
    const check = checkDrivingTime(
      days(
        '2026-11-02',
        start(),
        [work(0, 300), rest(300, 420), work(420, 1200), rest(1200, 1440)],
        ...restDays(),
      ),
    );
    expect(check.findings.filter((f) => f.kind === 'daily_rest')).toEqual([
      { kind: 'daily_rest', date: '2026-11-02', minute: 600, minutes: 120, limitMinutes: 540 },
    ]);
  });

  it('counts only the part of a rest inside the 24 hours: a 10 hour rest that begins 18 hours in is not enough', () => {
    // The rest runs 04:00 to 14:00 on the 3rd, but the 24 hours end at 10:00, so 6 hours of it are inside.
    expect(rested(work(0, 240), rest(240, 840), work(840, 1440))).toEqual(['daily_rest']);
    // The same rest beginning 15 hours in (01:00 to 11:00) has exactly 9 hours inside.
    expect(rested(work(0, 60), rest(60, 660), work(660, 1440))).toEqual([]);
  });

  it('is not met by a rest with a minute too few inside the 24 hours', () => {
    expect(rested(work(0, 60), rest(60, 700), work(700, 1440))).toEqual([]);
    expect(rested(work(0, 61), rest(61, 700), work(700, 1440))).toEqual(['daily_rest']);
  });

  it('does not take a rest of 3 hours in the day as the start of new 24 hours: the 9 hours after it are what is looked for', () => {
    // 3 hours of rest from 14:00 to 17:00 on the 2nd, then work, then 9 hours from 21:00 (to 06:00 on the 3rd).
    const split = days(
      '2026-11-02',
      [rest(0, 600), work(600, 840), rest(840, 1020), work(1020, 1260), rest(1260, 1440)],
      [rest(0, 360), work(360, 1200), rest(1200, 1440)],
      ...restDays(),
    );
    expect(restKinds(split)).toEqual([]);
  });

  it('does not count time not known against the driver: it may have been the rest', () => {
    // The 3rd from 00:00 to 11:40 is not known: it could have been a long rest. With work there instead it is flagged.
    expect(rested(unknownTime(0, 700), work(700, 1440))).toEqual([]);
    expect(rested(work(0, 700), work(700, 1440))).toEqual(['daily_rest']);
    // A day with no record at all is time not known, the same.
    expect(
      restKinds([
        { date: '2026-11-02', segments: start() },
        { date: '2026-11-04', segments: [rest(0, 1440)] },
        { date: '2026-11-05', segments: [rest(0, 1440)] },
      ]),
    ).toEqual([]);
    // And a day that did not read.
    expect(
      restKinds([
        { date: '2026-11-02', segments: start() },
        { date: '2026-11-03', segments: undefined },
        { date: '2026-11-04', segments: [rest(0, 1440)] },
      ]),
    ).toEqual([]);
  });

  it('judges only the 24 hours the days hold all of, so the days at the ends never make a flag', () => {
    // A rest to 10:00 and work to the end of the days: the 24 hours are not all there.
    expect(restKinds(days('2026-11-02', start()))).toEqual([]);
    expect(restKinds(days('2026-11-02', [work(0, 1440)], [work(0, 1440)]))).toEqual([]);
    // Once the days run on to the end of the 24 hours the same stretch is flagged.
    expect(restKinds(days('2026-11-02', start(), [work(0, 1440)]))).toEqual(['daily_rest']);
  });

  it('leaves out time with a crew of two drivers, whose daily rest may be taken within 30 hours', () => {
    const crewDays = (): RuleDay[] =>
      days(
        '2026-11-02',
        [rest(0, 600), crewSeg(600, 1440, 'work')],
        [crewSeg(0, 1440, 'work')],
        ...restDays(),
      );
    expect(restKinds(crewDays())).toEqual([]);
    // The same days with one driver are flagged.
    expect(restKinds(days('2026-11-02', start(), [work(0, 1440)], ...restDays()))).toEqual([
      'daily_rest',
    ]);
  });
});

/** Stretches laid end to end from midnight, cut into days; the last day is filled out with work so that no rest runs to the end. */
function chain(date: string, ...parts: [ActivityState, number][]): RuleDay[] {
  const all: DaySegment[] = [];
  let at = 0;
  for (const [state, minutes] of parts) {
    all.push(seg(at, at + minutes, state));
    at += minutes;
  }
  const dayCount = Math.ceil(at / 1440);
  all.push(seg(at, dayCount * 1440, 'work'));
  return Array.from({ length: dayCount }, (_, i) => ({
    date: new Date(Date.parse(`${date}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    segments: all
      .filter((s) => s.to > i * 1440 && s.from < (i + 1) * 1440)
      .map((s) => ({
        ...s,
        from: Math.max(s.from, i * 1440) - i * 1440,
        to: Math.min(s.to, (i + 1) * 1440) - i * 1440,
      })),
  }));
}

describe('a rest on a ferry or train, interrupted to drive on or off', () => {
  const daily = (restParts: [ActivityState, number][]) =>
    restKinds(chain('2026-11-02', ['rest', 1500], ['work', 900], ...restParts, ['work', 600]));

  it('is joined into one rest when it is interrupted at most twice for an hour in all', () => {
    // Rest 4h, 30 minutes of driving, 6h 10 of rest: one rest of 10h 40 once joined.
    expect(
      daily([
        ['rest', 240],
        ['drive', 30],
        ['rest', 370],
      ]),
    ).toEqual([]);
    // Twice, for 25 and 35 minutes (an hour in all).
    expect(
      daily([
        ['rest', 200],
        ['drive', 25],
        ['rest', 150],
        ['drive', 35],
        ['rest', 190],
      ]),
    ).toEqual([]);
  });

  it('is not joined past that: 90 minutes, or a third interruption', () => {
    expect(
      daily([
        ['rest', 240],
        ['drive', 90],
        ['rest', 310],
      ]),
    ).toEqual(['daily_rest']);
    expect(
      daily([
        ['rest', 150],
        ['drive', 10],
        ['rest', 150],
        ['drive', 10],
        ['rest', 150],
        ['drive', 10],
        ['rest', 150],
      ]),
    ).toEqual(['daily_rest']);
  });
});

describe('weekly rest', () => {
  /** A day of working, 06:00 to 18:00 with a rest from 18:00 to 06:00 the day after (a regular 12 hour rest). */
  const working = (): DaySegment[] => [rest(0, 360), work(360, 1080), rest(1080, 1440)];
  const off = (): DaySegment[] => [rest(0, 1440)];

  it('is met by a rest of 24 hours or more starting within six days of the last', () => {
    // The weekly rest ends 06:00 on the 2nd; six working days; the next weekly rest starts 18:00 on the 7th, 5 days 12 hours on.
    expect(
      restKinds(
        days('2026-11-01', off(), ...Array.from({ length: 6 }, working), off(), off(), working()),
      ),
    ).toEqual([]);
  });

  it('flags a weekly rest that did not start within six 24-hour periods, at the end of the six days', () => {
    // Seven working days follow, with only 12 hour rests, and the next rest of 24 hours begins after 06:00 on the 8th.
    const all = days(
      '2026-11-01',
      off(),
      ...Array.from({ length: 7 }, working),
      off(),
      off(),
      working(),
    );
    const found = checkDrivingTime(all).findings.filter((f) => f.kind === 'weekly_rest');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ date: '2026-11-08', minute: 360, limitMinutes: 8640 });
  });

  it('does not flag a week that runs on past the days it was seen in', () => {
    expect(restKinds(days('2026-11-01', off(), working(), working(), working()))).toEqual([]);
  });

  it('does not count a gap of days with no record against the driver: it may have been the weekly rest', () => {
    const withGap = [
      ...days('2026-11-01', off(), working(), working()),
      ...days('2026-11-10', working(), off(), off(), working()),
    ];
    expect(restKinds(withGap)).toEqual([]);
    // The same days with working days filling the gap are flagged.
    const filled = days(
      '2026-11-01',
      off(),
      ...Array.from({ length: 8 }, working),
      off(),
      off(),
      working(),
    );
    expect(restKinds(filled)).toEqual(['weekly_rest']);
  });
});

describe('reduced daily rests by the part inside the 24 hours', () => {
  const weekly: [ActivityState, number] = ['rest', 2000];
  const cycles = (workMinutes: number): [ActivityState, number][] =>
    Array.from(
      { length: 4 },
      () =>
        [
          ['work', workMinutes],
          ['rest', 600],
        ] as [ActivityState, number][],
    ).flat();

  it('counts a 10 hour rest that begins 14 hours in: all 10 hours are inside', () => {
    const found = checkDrivingTime(
      chain('2026-11-02', weekly, ...cycles(840), ['work', 300]),
    ).findings;
    expect(found.filter((f) => f.kind === 'reduced_daily_rests').map((f) => f.minutes)).toEqual([
      4,
    ]);
    expect(found.filter((f) => f.kind === 'daily_rest')).toEqual([]);
  });

  it('does not count a 10 hour rest that begins 18 hours in: it is a missing daily rest, and is reported as that alone', () => {
    const found = checkDrivingTime(
      chain('2026-11-02', weekly, ...cycles(1080), ['work', 300]),
    ).findings;
    expect(found.filter((f) => f.kind === 'reduced_daily_rests')).toEqual([]);
    expect(found.filter((f) => f.kind === 'daily_rest').length).toBeGreaterThan(0);
  });
});

describe('reduced daily rests', () => {
  /** A day ending in a rest of the given length, from the minute after the working: rest from 06:00-ish to give the day a 10 hour rest. */
  const tenHours = (): DaySegment[] => [rest(0, 360), work(360, 1080), rest(1080, 1440)];
  // The rest across midnight runs 18:00 to 06:00 the next day: 12 hours. For 10 hours end the work at 20:00 and start at 06:00.
  const reducedDay = (): DaySegment[] => [rest(0, 360), work(360, 1200), rest(1200, 1440)];
  const weeklyRestDay = (): DaySegment[] => [rest(0, 1440)];

  it('allows three between weekly rests and flags the fourth', () => {
    const three = days(
      '2026-11-02',
      weeklyRestDay(),
      weeklyRestDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
    );
    // Rests run 20:00 to 06:00 (10 hours): after the weekly rest, rests ending on the 5th, 6th, 7th and 8th morning are reduced.
    const found = checkDrivingTime(three).findings.filter((f) => f.kind === 'reduced_daily_rests');
    expect(found.map((f) => f.minutes)).toEqual([4]);
    expect(found[0]).toMatchObject({ limitMinutes: 3 });
    expect(
      restKinds(
        days(
          '2026-11-02',
          weeklyRestDay(),
          weeklyRestDay(),
          reducedDay(),
          reducedDay(),
          reducedDay(),
          reducedDay(),
        ),
      ),
    ).toEqual([]);
  });

  it('begins the count again after a weekly rest', () => {
    const all = days(
      '2026-11-02',
      weeklyRestDay(),
      weeklyRestDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
      weeklyRestDay(),
      weeklyRestDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
      reducedDay(),
    );
    expect(restKinds(all)).toEqual([]);
  });

  it('does not count a rest of 11 hours or more, or one with time not known in it', () => {
    const regular = (): DaySegment[] => [rest(0, 360), work(360, 1080), rest(1080, 1440)];
    expect(
      restKinds(
        days(
          '2026-11-02',
          weeklyRestDay(),
          weeklyRestDay(),
          regular(),
          regular(),
          regular(),
          regular(),
          regular(),
          regular(),
        ),
      ),
    ).toEqual([]);
    const maybe = (): DaySegment[] => [
      unknownTime(0, 100),
      rest(100, 360),
      work(360, 1200),
      rest(1200, 1440),
    ];
    expect(
      restKinds(
        days(
          '2026-11-02',
          weeklyRestDay(),
          weeklyRestDay(),
          maybe(),
          maybe(),
          maybe(),
          maybe(),
          maybe(),
          maybe(),
        ),
      ),
    ).toEqual([]);
    expect(tenHours()).toHaveLength(3);
  });

  it('does not count a rest that might be the second part of a split rest, with another rest of 3 hours or more before it', () => {
    const split = (): DaySegment[] => [
      rest(0, 360),
      work(360, 600),
      rest(600, 780),
      work(780, 1200),
      rest(1200, 1440),
    ];
    expect(
      restKinds(
        days(
          '2026-11-02',
          weeklyRestDay(),
          weeklyRestDay(),
          split(),
          split(),
          split(),
          split(),
          split(),
          split(),
        ),
      ),
    ).toEqual([]);
  });
});
