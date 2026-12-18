import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

import { duckOthers, restoreOthers } from './audio-focus';
import type { PhoneVoice } from './voices';

/**
 * The one place the app speaks from (turns, hazards, cameras, the voice questions), so that every line turns other audio
 * down before it and back up after it. Lines in a row keep it down; it comes back when the last one ends.
 */

/** A line that never reports finishing must not leave the music down for good: give up waiting after this long, plus time
 *  for its length. */
const GIVE_UP_AFTER_MS = 5_000;
const GIVE_UP_PER_CHARACTER_MS = 120;
const RETRY_RESTORE_MS = 600;

const speaking = new Map<number, ReturnType<typeof setTimeout>>();
let lastId = 0;
/** The microphone is open. Changing the audio session then would cut the recording off. */
let listening = false;
let watchingRecognition = false;
/** The voice everything is spoken in. None until the phone's list has been read, and then the phone's usual one is used. */
let speakingVoice: string | undefined;

export interface SayOptions {
  /** Cuts off whatever is being said: for a line that is about to be out of date. */
  readonly interrupt?: boolean | undefined;
  /** Speaks in this voice (for a sample), or with `null` in the phone's usual one. Left out: the driver's voice. */
  readonly voice?: string | null | undefined;
  readonly onDone?: (() => void) | undefined;
  readonly onError?: (() => void) | undefined;
}

/** Hands the sound back, if nothing is speaking or listening. */
function restoreIfQuiet(retry = true): void {
  if (speaking.size > 0 || listening) return;
  if (!restoreOthers() && retry) setTimeout(() => restoreIfQuiet(false), RETRY_RESTORE_MS);
}

function forget(id: number): boolean {
  const timer = speaking.get(id);
  if (timer === undefined) return false;
  clearTimeout(timer);
  speaking.delete(id);
  return true;
}

function finish(id: number): void {
  if (forget(id)) restoreIfQuiet();
}

function watchForHang(id: number, text: string): ReturnType<typeof setTimeout> {
  return setTimeout(
    () => {
      void Speech.isSpeakingAsync().then((busy) => {
        if (!speaking.has(id)) return;
        if (busy) speaking.set(id, watchForHang(id, text));
        else finish(id);
      });
    },
    GIVE_UP_AFTER_MS + text.length * GIVE_UP_PER_CHARACTER_MS,
  );
}

/**
 * Sets the voice for everything spoken from now on. Only ever one the phone has just listed: an iPhone given a voice it does
 * not have says nothing at all.
 */
export function setSpeakingVoice(voice: string | undefined): void {
  speakingVoice = voice;
}

/** Every voice on the phone, in every language. */
export function listVoices(): Promise<PhoneVoice[]> {
  return Speech.getAvailableVoicesAsync();
}

/** Speaks a line in British English with other audio turned down. */
export function say(text: string, options: SayOptions = {}): void {
  const { interrupt, onDone, onError } = options;
  const chosen = options.voice === undefined ? speakingVoice : (options.voice ?? undefined);
  const id = ++lastId;
  if (speaking.size === 0) duckOthers();
  speaking.set(id, watchForHang(id, text));

  const speak = (voice: string | undefined): void => {
    // Stopped while the line before was still being cut off.
    if (!speaking.has(id)) return;
    Speech.speak(text, {
      language: 'en-GB',
      ...(voice === undefined ? {} : { voice }),
      onDone: () => {
        finish(id);
        onDone?.();
      },
      onStopped: () => finish(id),
      onError: () => {
        // A voice that needs signal, or has been removed: the line matters more than the voice.
        if (voice !== undefined && speaking.has(id)) {
          speak(undefined);
          return;
        }
        finish(id);
        onError?.();
      },
    });
  };

  if (!interrupt) {
    speak(chosen);
    return;
  }
  for (const other of [...speaking.keys()]) if (other !== id) forget(other);
  void Speech.stop().then(() => speak(chosen));
}

/** Stops talking and hands the sound back. */
export async function stopSpeaking(): Promise<void> {
  for (const id of [...speaking.keys()]) forget(id);
  await Speech.stop();
  restoreIfQuiet();
}

export function isSpeaking(): Promise<boolean> {
  return Speech.isSpeakingAsync();
}

/**
 * Call before opening the microphone. When the recogniser finishes, other audio is handed back: on an iPhone the
 * recogniser takes the sound over and never returns it by itself, which left music stopped after a voice report.
 * Listened for here, once, rather than in a screen, so it still happens if the screen has gone.
 */
export function watchListening(): void {
  if (watchingRecognition) return;
  watchingRecognition = true;
  ExpoSpeechRecognitionModule.addListener('start', () => {
    listening = true;
  });
  ExpoSpeechRecognitionModule.addListener('end', () => {
    listening = false;
    restoreIfQuiet();
  });
}

/** For tests: forget what is being said or heard. */
export function resetVoiceOutput(): void {
  for (const id of [...speaking.keys()]) forget(id);
  listening = false;
  watchingRecognition = false;
  speakingVoice = undefined;
}
