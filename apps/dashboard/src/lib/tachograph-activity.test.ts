import type { TachographActivityDay } from '@wagonwise/contracts/tachograph';
import { describe, expect, it } from 'vitest';
import {
  canStep,
  cardNumbersIn,
  checkedNote,
  clockText,
  dayTotals,
  daysNewestFirst,
  durationText,
  findingsHeading,
  findingText,
  hasExcess,
  RULE_SETS,
  segmentText,
  stepWindow,
  weekText,
  windowEndingOn,
  workingDaysText,
} from './tachograph-activity';

describe('how times are written', () => {
  it('says a length of time the way a person does', () => {
    expect(durationText(0)).toBe('0 min');
    expect(durationText(45)).toBe('45 min');
    expect(durationText(60)).toBe('1h');
    expect(durationText(270)).toBe('4h 30');
    expect(durationText(605)).toBe('10h 05');
  });

  it('says a minute of the day as a clock time, to the end of the day', () => {
    expect(clockText(0)).toBe('00:00');
    expect(clockText(495)).toBe('08:15');
    expect(clockText(1440)).toBe('24:00');
  });

  it('says a stretch of the day, and when the driver entered it by hand', () => {
    expect(segmentText({ from: 495, to: 630, state: 'drive', manual: false })).toBe(
      'Driving 08:15 to 10:30 (2h 15)',
    );
    expect(segmentText({ from: 0, to: 1440, state: 'rest', manual: true })).toBe(
      'Break or rest 00:00 to 24:00 (24h), entered by hand with the card out',
    );
  });
});

describe('dayTotals', () => {
  it('adds up the minutes in each state and leaves time with no record out', () => {
    expect(
      dayTotals([
        { from: 60, to: 300, state: 'drive', manual: false },
        { from: 300, to: 345, state: 'rest', manual: false },
        { from: 345, to: 600, state: 'drive', manual: false },
        { from: 600, to: 700, state: 'work', manual: false },
        { from: 900, to: 1440, state: 'unknown', manual: false },
      ]),
    ).toEqual({ drive: 495, work: 100, available: 0, rest: 45, unknown: 540 });
  });
});

describe('the window of days shown', () => {
  it('lists the days of a period, newest first', () => {
    expect(daysNewestFirst('2026-11-01', '2026-11-04')).toEqual([
      '2026-11-04',
      '2026-11-03',
      '2026-11-02',
      '2026-11-01',
    ]);
  });

  it('is a fortnight ending on the day given', () => {
    expect(windowEndingOn('2026-11-28')).toEqual({ from: '2026-11-15', to: '2026-11-28' });
    expect(windowEndingOn('2026-03-05')).toEqual({ from: '2026-02-20', to: '2026-03-05' });
  });

  const covered = { from: '2026-09-01', to: '2026-11-28' };

  it('steps a fortnight at a time, and stops at the days the files cover', () => {
    expect(stepWindow('2026-11-28', -1, covered)).toBe('2026-11-14');
    expect(stepWindow('2026-11-14', 1, covered)).toBe('2026-11-28');
    expect(stepWindow('2026-11-20', 1, covered)).toBe('2026-11-28');
    // The earliest window ends a fortnight after the first day, so it starts on it.
    expect(stepWindow('2026-09-20', -1, covered)).toBe('2026-09-14');
    expect(stepWindow('2026-09-14', -1, covered)).toBe('2026-09-14');
  });

  it('knows when there is nowhere further to go', () => {
    expect(canStep('2026-11-28', 1, covered)).toBe(false);
    expect(canStep('2026-11-28', -1, covered)).toBe(true);
    expect(canStep('2026-09-14', -1, covered)).toBe(false);
    // Less than a fortnight covered: one window, no steps.
    const short = { from: '2026-11-20', to: '2026-11-28' };
    expect(canStep('2026-11-28', -1, short)).toBe(false);
    expect(canStep('2026-11-28', 1, short)).toBe(false);
  });
});

describe('cardNumbersIn', () => {
  const day = (cardNumber: string | undefined): TachographActivityDay => ({
    date: '2026-11-01',
    distanceKm: 0,
    fileId: 'f',
    ...(cardNumber === undefined ? {} : { cardNumber }),
    segments: [],
  });

  it('is nothing when the days come from one card, or no card number read', () => {
    expect(cardNumbersIn([day('A1'), day('A1'), day(undefined)])).toEqual([]);
    expect(cardNumbersIn([])).toEqual([]);
  });

  it('lists the card numbers when the days come from more than one', () => {
    expect(cardNumbersIn([day('B2'), day('A1'), day('B2')])).toEqual(['A1', 'B2']);
  });
});

describe('possible infringements in words', () => {
  it('says each kind with what was driven, the limit and where it went past', () => {
    expect(
      findingText({
        kind: 'continuous_driving',
        date: '2026-11-04',
        minute: 330,
        minutes: 540,
        limitMinutes: 270,
      }),
    ).toBe(
      '4 Nov: 9h of driving with no break that counts (limit 4h 30), over the limit from 05:30',
    );
    expect(
      findingText({
        kind: 'daily_driving',
        date: '2026-11-04',
        minute: 900,
        minutes: 610,
        limitMinutes: 600,
      }),
    ).toBe('4 Nov: 10h 10 of driving between daily rests (limit 10h), over the limit from 15:00');
    expect(
      findingText({
        kind: 'daily_driving',
        date: '2026-11-06',
        minute: 900,
        minutes: 560,
        limitMinutes: 540,
      }),
    ).toContain('the two 10-hour days this week already used');
    expect(
      findingText({
        kind: 'weekly_driving',
        date: '2026-11-02',
        minute: 0,
        minutes: 3395,
        limitMinutes: 3360,
      }),
    ).toBe('Week of 2 Nov: 56h 35 of driving in the week (limit 56h)');
    expect(
      findingText({
        kind: 'fortnightly_driving',
        date: '2026-11-02',
        minute: 0,
        minutes: 5670,
        limitMinutes: 5400,
      }),
    ).toBe('Weeks of 2 Nov and the week after: 94h 30 of driving in the two weeks (limit 90h)');
  });

  it('says the rest kinds with what the card shows, never that a rule was kept', () => {
    expect(
      findingText({
        kind: 'daily_rest',
        date: '2026-11-03',
        minute: 600,
        minutes: 120,
        limitMinutes: 540,
      }),
    ).toBe(
      '3 Nov: no daily rest of 9h seen in the 24 hours from 10:00 (the longest rest seen in them was 2h, counting any time not known)',
    );
    expect(
      findingText({
        kind: 'reduced_daily_rests',
        date: '2026-11-07',
        minute: 1200,
        minutes: 4,
        limitMinutes: 3,
      }),
    ).toBe(
      '7 Nov: 4 daily rests of under 11h since the last weekly rest, from the one starting 20:00 (limit 3)',
    );
    expect(
      findingText({
        kind: 'weekly_rest',
        date: '2026-11-08',
        minute: 360,
        minutes: 9000,
        limitMinutes: 8640,
      }),
    ).toBe(
      '8 Nov: no weekly rest of 24h or more had started by 06:00, six days after the last one ended',
    );
  });

  it('says the GB domestic kinds as a working day, with what the card shows', () => {
    expect(
      findingText({
        kind: 'domestic_daily_driving',
        date: '2026-11-04',
        minute: 330,
        minutes: 630,
        limitMinutes: 600,
      }),
    ).toBe(
      '4 Nov: 10h 30 of driving in a working day, the 24 hours from the start of duty (limit 10h), over the limit from 05:30',
    );
    expect(
      findingText({
        kind: 'domestic_duty',
        date: '2026-11-03',
        minute: 1020,
        minutes: 690,
        limitMinutes: 660,
      }),
    ).toBe(
      '3 Nov: 11h 30 on duty, driving and other work, in a working day with driving in it (limit 11h), over the limit from 17:00',
    );
  });

  it('says a week and how many of its days there are records for', () => {
    expect(weekText({ weekStart: '2026-11-02', drivingMinutes: 2480, daysWithRecords: 5 })).toBe(
      'Week of 2 Nov: 41h 20 driving (5 of 7 days have records)',
    );
  });

  it('says what a marked stretch is past on the hover', () => {
    expect(
      segmentText({
        from: 330,
        to: 600,
        state: 'drive',
        manual: false,
        exceeds: ['continuous_driving'],
      }),
    ).toBe('Driving 05:30 to 10:00 (4h 30), past 4h 30 of driving without a break that counts');
  });

  it('knows a day with driving past a limit', () => {
    const base = { date: '2026-11-02', distanceKm: 0, fileId: 'f' };
    expect(
      hasExcess({ ...base, segments: [{ from: 0, to: 60, state: 'drive', manual: false }] }),
    ).toBe(false);
    expect(
      hasExcess({
        ...base,
        segments: [{ from: 0, to: 60, state: 'drive', manual: false, exceeds: ['daily_driving'] }],
      }),
    ).toBe(true);
    expect(hasExcess({ ...base, segments: null })).toBe(false);
  });
});

describe('the rules a driver is checked against', () => {
  it('offers the three sets, the EU rules first', () => {
    expect(RULE_SETS.map((r) => r.value)).toEqual([
      'assimilated',
      'gb_domestic',
      'gb_domestic_light_goods',
    ]);
  });

  it('says what was checked for each, and never that a rule was kept', () => {
    const eu = checkedNote('assimilated');
    expect(eu).toContain('4h 30');
    expect(eu).toContain('weekly rest');
    const domestic = checkedNote('gb_domestic');
    expect(domestic).toContain('10 hours of driving');
    expect(domestic).toContain('11 hours on duty');
    expect(domestic).toContain('none of the EU limits are');
    expect(domestic).not.toContain('4h 30');
    const light = checkedNote('gb_domestic_light_goods');
    expect(light).toContain('the 11 hour duty limit is not checked');
    expect(light).not.toContain('11 hours on duty');
    for (const note of [eu, domestic, light]) {
      expect(note).toContain('not the legal record');
      expect(note.toLowerCase()).not.toContain('compliant');
      expect(note.toLowerCase()).not.toContain('up to date');
    }
  });
});

describe('what the domestic check looked at', () => {
  it('says how many working days were checked, and what became of the rest', () => {
    expect(workingDaysText({ judged: 6, exempt: 0, notJudged: 0 })).toBe('6 working days checked');
    expect(workingDaysText({ judged: 1, exempt: 2, notJudged: 3 })).toBe(
      '1 working day checked, 2 in a week with no day over 4 hours of driving, which is exempt, 3 not checked, because where they started is not known (a rest of 24 hours or more has to be seen first)',
    );
  });

  it('never says nothing was found when nothing was checked', () => {
    expect(findingsHeading(0, undefined)).toBe('No possible infringements found in these days');
    expect(findingsHeading(0, { judged: 4, exempt: 0, notJudged: 0 })).toBe(
      'No possible infringements found in these days',
    );
    expect(findingsHeading(0, { judged: 4, exempt: 0, notJudged: 2 })).toBe(
      'No possible infringements found in the working days that could be checked',
    );
    expect(findingsHeading(0, { judged: 0, exempt: 0, notJudged: 5 })).toBe(
      'No working days could be checked in these days',
    );
    expect(findingsHeading(0, { judged: 0, exempt: 3, notJudged: 0 })).toBe(
      'No possible infringements found in these days, but no working day was checked',
    );
    expect(findingsHeading(1, { judged: 0, exempt: 0, notJudged: 5 })).toBe(
      '1 possible infringement in these days',
    );
    expect(findingsHeading(3, undefined)).toBe('3 possible infringements in these days');
  });
});
