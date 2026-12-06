import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import type { Activity, ActivityKind, RuleSet } from '../lib/driver-hours';
import { addEntry, changeEntry, removeEntry } from '../lib/shift-entries';
import { switchActivity } from '../lib/shift-log';

const SHIFT_KEY = 'wagonwise.shift';

interface Saved {
  readonly log: Activity[];
  readonly rules: RuleSet;
  readonly extensionsLeft: number;
}

export interface ShiftStore extends Saved {
  /** `manual` today: the driver taps. A tachograph source will plug in here later. */
  readonly source: 'manual';
  restore(): Promise<void>;
  /** Moves on to `kind` now, or ends the shift with `finish`. */
  record(kind: ActivityKind | 'finish', now?: number): Promise<void>;
  setRules(rules: RuleSet): Promise<void>;
  setExtensionsLeft(count: number): Promise<void>;
  /** Adds something done but not recorded. Resolves to why it could not be added, or nothing when it was. */
  addEntry(
    entry: { readonly kind: ActivityKind; readonly start: number; readonly end: number },
    now?: number,
  ): Promise<string | undefined>;
  /** Changes the entry at `index` of `log`. Resolves to why it could not be changed, or nothing when it was. */
  updateEntry(
    index: number,
    change: {
      readonly kind: ActivityKind;
      readonly start: number;
      readonly end?: number | undefined;
    },
    now?: number,
  ): Promise<string | undefined>;
  /** Takes the entry at `index` of `log` out, as if it never happened. */
  removeEntry(index: number): Promise<void>;
  /** Forgets every recorded activity on this phone. The rules and the 10-hour-day count the driver chose stay as they are. */
  clear(): Promise<void>;
}

// Kept on the phone only (the same SecureStore the app already uses for small local state). Nothing is sent to a server.
const DEFAULTS: Saved = { log: [], rules: 'assimilated_eu', extensionsLeft: 0 };

const persist = (saved: Saved): Promise<void> =>
  SecureStore.setItemAsync(SHIFT_KEY, JSON.stringify(saved));

export const useShiftStore = create<ShiftStore>((set, get) => {
  const save = async (change: Partial<Saved>): Promise<void> => {
    const { log, rules, extensionsLeft } = get();
    const next = { log, rules, extensionsLeft, ...change };
    set(next);
    await persist(next);
  };
  return {
    ...DEFAULTS,
    source: 'manual',

    async restore() {
      const raw = await SecureStore.getItemAsync(SHIFT_KEY);
      if (raw === null) return;
      try {
        const parsed = JSON.parse(raw) as Partial<Saved>;
        set({
          log: Array.isArray(parsed.log) ? parsed.log : [],
          rules: parsed.rules === 'gb_domestic' ? 'gb_domestic' : 'assimilated_eu',
          extensionsLeft: Number.isInteger(parsed.extensionsLeft)
            ? Math.min(2, Math.max(0, parsed.extensionsLeft as number))
            : 0,
        });
      } catch {
        // A damaged record is ignored rather than crashing the app; the driver starts again.
      }
    },

    record: (kind, now = Date.now()) => save({ log: switchActivity(get().log, kind, now) }),
    setRules: (rules) => save({ rules }),
    setExtensionsLeft: (count) => save({ extensionsLeft: Math.min(2, Math.max(0, count)) }),
    async addEntry(entry, now = Date.now()) {
      const result = addEntry(get().log, entry, now);
      if ('problem' in result) return result.problem;
      await save({ log: result.log });
      return undefined;
    },

    async updateEntry(index, change, now = Date.now()) {
      const result = changeEntry(get().log, index, change, now);
      if ('problem' in result) return result.problem;
      await save({ log: result.log });
      return undefined;
    },

    removeEntry: (index) => save({ log: removeEntry(get().log, index) }),
    clear: () => save({ log: [] }),
  };
});
