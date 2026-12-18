import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import { listVoices, setSpeakingVoice } from '../lib/voice-output';
import { automaticVoice, britishVoices, type VoiceOption } from '../lib/voices';

const KEY = 'wagonwise.voice';

export interface VoiceStore {
  /** The voice the driver picked, or `null` to leave it to the app. */
  readonly savedId: string | null;
  /** The phone's British voices, best first. */
  readonly voices: readonly VoiceOption[];
  /** Whether the phone's list has been read at least once. */
  readonly listed: boolean;
  restore(): Promise<void>;
  /** Reads the phone's list again: a voice may have been downloaded or removed while the app was away. */
  refresh(): Promise<void>;
  choose(id: string | null): Promise<void>;
}

/** Tells the speech module which voice to use: the driver's if the phone still has it, the phone's usual one if not. */
function apply(savedId: string | null, voices: readonly VoiceOption[]): void {
  setSpeakingVoice(
    savedId === null ? automaticVoice(voices)?.id : voices.find((v) => v.id === savedId)?.id,
  );
}

/** Which voice the app speaks in. The choice is kept on the phone only. */
export const useVoiceStore = create<VoiceStore>((set, get) => ({
  savedId: null,
  voices: [],
  listed: false,

  async restore() {
    try {
      const stored = await SecureStore.getItemAsync(KEY);
      if (stored !== null && stored !== '') set({ savedId: stored });
    } catch {
      // Unreadable: the app chooses, which is what a new driver gets.
    }
    await get().refresh();
  },

  async refresh() {
    try {
      const all = await listVoices();
      // No voices at all is the speech engine not answering, not every voice removed: keep what was known.
      if (all.length === 0) {
        set({ listed: true });
        return;
      }
      const voices = britishVoices(all);
      set({ voices, listed: true });
      apply(get().savedId, voices);
    } catch {
      // The phone would not say: keep what was known.
      set({ listed: true });
    }
  },

  async choose(id) {
    set({ savedId: id });
    apply(id, get().voices);
    await SecureStore.setItemAsync(KEY, id ?? '');
  },
}));
