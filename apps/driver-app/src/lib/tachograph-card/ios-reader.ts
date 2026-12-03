import { requireOptionalNativeModule } from 'expo';

import { fromBase64, toBase64 } from './base64';
import { hex } from './ccid';
import { CardError } from './errors';
import type { CardReader, CardReaderProvider } from './reader';

/**
 * What the iPhone native module (modules/usb-card-reader, `ios/`) offers. iOS drives the reader itself, so these are whole card
 * commands and answers, as base64: none of the USB protocol the Android side needs (`ccid.ts`) is involved.
 */
export interface SmartCardReaderNative {
  /** `available` is false when iOS gives the app no smart-card slot manager at all. */
  readers(): Promise<{ readonly available: boolean; readonly slots: readonly string[] }>;
  /** `missing`, `empty`, `probing`, `mute`, `valid` or `unknown`. */
  cardState(slot: string): Promise<string>;
  /** Takes the card and gives its answer-to-reset. */
  connect(slot: string): Promise<string>;
  transmit(commandBase64: string): Promise<string>;
  disconnect(): void;
}

/** The native module, or `null` on Android and in a build that does not have it. */
export function smartCardReaderNative(): SmartCardReaderNative | null {
  return requireOptionalNativeModule<SmartCardReaderNative>('SmartCardReader');
}

/** iOS can take a moment to list a reader, or to settle on whether a card is in it. */
const TRIES = 10;
const PAUSE_MS = 300;
/** Longer than any single card command takes, so a reader that never answers does not leave the screen reading for ever. */
const ANSWER_TIMEOUT_MS = 20_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Turns anything the native module throws into something the screen can explain. */
function asCardError(error: unknown): CardError {
  if (error instanceof CardError) return error;
  const text = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === 'ERR_NO_READER') return new CardError('no_reader', text);
  if (code === 'ERR_NO_CARD') return new CardError('no_card', text);
  if (code === 'ERR_CARD_REMOVED') return new CardError('card_removed', text);
  return new CardError('read_failed', text);
}

async function answered<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new CardError('read_failed', 'the reader did not answer in time')),
          timeoutMs,
        );
      }),
    ]);
  } catch (error) {
    throw asCardError(error);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * The card reader on an iPhone. `log` is told what iOS and the card said (reader names, the card's state and answer-to-reset, error
 * numbers; never what is on the card), so a first run on a real phone can be understood afterwards.
 */
export function createSmartCardProvider(
  native: SmartCardReaderNative,
  log: (line: string) => void = () => undefined,
  wait: (ms: number) => Promise<void> = pause,
  answerTimeoutMs: number = ANSWER_TIMEOUT_MS,
): CardReaderProvider {
  const ask = <T>(work: Promise<T>) => answered(work, answerTimeoutMs);

  /** The first reader slot iOS lists, giving it a few tries to appear. */
  async function findSlot(): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const found = await ask(native.readers());
      if (!found.available) {
        log('iOS gave the app no smart-card slot manager');
        throw new CardError('no_reader', 'no smart-card slot manager');
      }
      const slot = found.slots[0];
      if (slot !== undefined) {
        log(`iOS lists these readers: ${found.slots.join('; ')}`);
        return slot;
      }
      if (attempt >= TRIES) {
        log('iOS lists no reader');
        throw new CardError('no_reader', 'iOS lists no reader');
      }
      await wait(PAUSE_MS);
    }
  }

  /** Waits for the reader to finish looking, then insists there is a card that answers. */
  async function requireCard(slot: string): Promise<void> {
    let state = await ask(native.cardState(slot));
    for (let attempt = 1; state === 'probing' && attempt < TRIES; attempt++) {
      await wait(PAUSE_MS);
      state = await ask(native.cardState(slot));
    }
    log(`the card slot is ${state}`);
    if (state === 'missing') throw new CardError('no_reader', 'the reader slot has gone');
    // A card that does not answer is most often in the wrong way round, which is what this message tells the driver to check.
    if (state !== 'valid') throw new CardError('no_card', `the card slot is ${state}`);
  }

  return {
    available: async () => (await ask(native.readers())).slots.length > 0,
    open: async (): Promise<CardReader> => {
      const slot = await findSlot();
      return {
        powerOn: async () => {
          await requireCard(slot);
          const atr = fromBase64(await ask(native.connect(slot)));
          log(`card answered to reset: ${hex(atr)}`);
          return atr;
        },
        transmit: async (command) => fromBase64(await ask(native.transmit(toBase64(command)))),
        powerOff: async () => {
          native.disconnect();
        },
      };
    },
  };
}
