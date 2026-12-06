import type { Activity } from './driver-hours';
import { hoursStatus } from './driver-hours';
import { addEntry, changeEntry, entryProblem, removeEntry } from './shift-entries';
import { KEEP_MS } from './shift-log';

const H = 3_600_000;
const now = 1_800_000_000_000;

describe('addEntry', () => {
  it('adds something the driver did not record, keeping the log in time order', () => {
    const log: Activity[] = [{ kind: 'driving', start: now - 2 * H, end: now - H }];
    const result = addEntry(log, { kind: 'rest', start: now - 10 * H, end: now - 3 * H }, now);
    expect(result).toEqual({
      log: [
        { kind: 'rest', start: now - 10 * H, end: now - 3 * H },
        { kind: 'driving', start: now - 2 * H, end: now - H },
      ],
    });
  });

  it('refuses an end that is not after the start', () => {
    expect(addEntry([], { kind: 'driving', start: now - H, end: now - H }, now)).toEqual({
      problem: 'The end has to be after the start.',
    });
    expect(addEntry([], { kind: 'driving', start: now - H, end: now - 2 * H }, now)).toEqual({
      problem: 'The end has to be after the start.',
    });
  });

  it('refuses a time that has not happened yet', () => {
    expect(addEntry([], { kind: 'driving', start: now - H, end: now + 1 }, now)).toEqual({
      problem: 'That has not happened yet. Use a time up to now.',
    });
  });

  it('refuses more than a day, and anything older than the app keeps', () => {
    expect(addEntry([], { kind: 'rest', start: now - 26 * H, end: now - H }, now)).toMatchObject({
      problem: expect.stringContaining('longer than a day'),
    });
    expect(
      addEntry([], { kind: 'driving', start: now - KEEP_MS - 2 * H, end: now - KEEP_MS - H }, now),
    ).toMatchObject({ problem: expect.stringContaining('15 days') });
  });

  it('refuses an overlap with another entry, or with the one going on now, but allows one that touches', () => {
    const log: Activity[] = [
      { kind: 'driving', start: now - 3 * H, end: now - 2 * H },
      { kind: 'other_work', start: now - H },
    ];
    const overlap = 'That overlaps another entry. Change or delete the other one first.';
    expect(
      addEntry(log, { kind: 'break', start: now - 150 * 60_000, end: now - 90 * 60_000 }, now),
    ).toEqual({
      problem: overlap,
    });
    expect(
      addEntry(log, { kind: 'break', start: now - 90 * 60_000, end: now - 30 * 60_000 }, now),
    ).toEqual({
      problem: overlap,
    });
    expect(addEntry(log, { kind: 'break', start: now - 2 * H, end: now - H }, now)).toHaveProperty(
      'log',
    );
  });
});

describe('changeEntry', () => {
  const log: Activity[] = [
    { kind: 'driving', start: now - 5 * H, end: now - 4 * H },
    { kind: 'driving', start: now - 2 * H, end: now - H },
    { kind: 'other_work', start: now - H },
  ];

  it('changes the type and the times, and does not compare an entry with itself', () => {
    const result = changeEntry(log, 1, { kind: 'break', start: now - 3 * H, end: now - H }, now);
    expect(result).toEqual({
      log: [log[0], { kind: 'break', start: now - 3 * H, end: now - H }, log[2]],
    });
  });

  it('keeps the activity going on now going: its end cannot be set', () => {
    const result = changeEntry(
      log,
      2,
      { kind: 'driving', start: now - 90 * 60_000, end: now - 1 },
      now,
    );
    expect(result).toMatchObject({ problem: expect.stringContaining('overlaps') });
    const moved = changeEntry(log, 2, { kind: 'driving', start: now - H + 600_000 }, now);
    expect(moved).toEqual({
      log: [log[0], log[1], { kind: 'driving', start: now - H + 600_000 }],
    });
  });

  it('refuses a change that clashes, and an entry that has gone', () => {
    expect(
      changeEntry(log, 0, { kind: 'driving', start: now - 5 * H, end: now - 90 * 60_000 }, now),
    ).toMatchObject({
      problem: expect.stringContaining('overlaps'),
    });
    expect(changeEntry(log, 9, { kind: 'driving', start: now - H, end: now }, now)).toEqual({
      problem: 'That entry is no longer there.',
    });
  });
});

describe('removeEntry', () => {
  it('takes an entry out and leaves the rest', () => {
    const log: Activity[] = [
      { kind: 'driving', start: 1, end: 2 },
      { kind: 'break', start: 3, end: 4 },
    ];
    expect(removeEntry(log, 0)).toEqual([{ kind: 'break', start: 3, end: 4 }]);
    expect(log).toHaveLength(2);
  });
});

describe('entryProblem', () => {
  it('has nothing to say about a good entry', () => {
    expect(entryProblem([], { kind: 'driving', start: now - H, end: now }, now)).toBeUndefined();
  });
});

it("deleting a test drive gives the driver their driving time back, as Tamer's report asked", () => {
  // A drive of 3 hours that was only a test route, after a night's rest.
  const log: Activity[] = [
    { kind: 'rest', start: now - 14 * H, end: now - 4 * H },
    { kind: 'driving', start: now - 3 * H },
  ];
  const options = { rules: 'assimilated_eu' as const, extensionsLeft: 0 };
  expect(hoursStatus(log, now, options).dailyDrivingMs).toBe(3 * H);
  expect(hoursStatus(removeEntry(log, 1), now, options).dailyDrivingMs).toBe(0);
});
