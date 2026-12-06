import type { Activity, ActivityKind } from './driver-hours';
import { KEEP_MS } from './shift-log';

/** The words for each kind of activity, on the entries screen. */
export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  driving: 'Driving',
  other_work: 'Other work',
  break: 'Break',
  rest: 'Rest',
};

const DAY_MS = 24 * 3_600_000;

export type EntryResult = { readonly log: Activity[] } | { readonly problem: string };

/** The log in time order, which is how every change leaves it. */
const inOrder = (log: readonly Activity[]): Activity[] =>
  [...log].sort((a, b) => a.start - b.start);

/**
 * Why `entry` cannot go in the log at `now`, in plain words, or undefined when it can. An entry with no end is the one going
 * on now (only an existing one can be like that); `ignore` is the position of the entry being changed, so it is not compared
 * with itself.
 */
export function entryProblem(
  log: readonly Activity[],
  entry: Activity,
  now: number,
  ignore?: number,
): string | undefined {
  const end = entry.end ?? now;
  if (entry.start < now - KEEP_MS)
    return 'The app only keeps the last 15 days, so that is too long ago.';
  if (end > now) return 'That has not happened yet. Use a time up to now.';
  if (end <= entry.start) return 'The end has to be after the start.';
  if (end - entry.start > DAY_MS)
    return 'That is longer than a day. Split it into shorter entries.';
  const clash = log.some(
    (other, i) => i !== ignore && entry.start < (other.end ?? now) && other.start < end,
  );
  return clash ? 'That overlaps another entry. Change or delete the other one first.' : undefined;
}

/** Adds something the driver did but did not record. It always has an end: only the activity going on now is open. */
export function addEntry(
  log: readonly Activity[],
  entry: { readonly kind: ActivityKind; readonly start: number; readonly end: number },
  now: number,
): EntryResult {
  const problem = entryProblem(log, entry, now);
  return problem === undefined ? { log: inOrder([...log, entry]) } : { problem };
}

/** Changes the entry at `index` (its type and times). The one going on now keeps going: it has no end to change. */
export function changeEntry(
  log: readonly Activity[],
  index: number,
  change: {
    readonly kind: ActivityKind;
    readonly start: number;
    readonly end?: number | undefined;
  },
  now: number,
): EntryResult {
  const existing = log[index];
  if (existing === undefined) return { problem: 'That entry is no longer there.' };
  const entry: Activity =
    existing.end === undefined
      ? { kind: change.kind, start: change.start }
      : { kind: change.kind, start: change.start, end: change.end ?? existing.end };
  const problem = entryProblem(log, entry, now, index);
  if (problem !== undefined) return { problem };
  return { log: inOrder(log.map((a, i) => (i === index ? entry : a))) };
}

/** Takes the entry at `index` out, as if it never happened (for example, a test route). */
export function removeEntry(log: readonly Activity[], index: number): Activity[] {
  return log.filter((_, i) => i !== index);
}

const when = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** "Mon 7 Dec, 09:10", in the phone's own time. */
export const entryTimeText = (ms: number): string => when.format(new Date(ms));
