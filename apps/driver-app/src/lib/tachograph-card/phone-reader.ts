import { CardError } from './errors';
import { createSmartCardProvider, smartCardReaderNative } from './ios-reader';
import type { CardReader } from './reader';
import { createUsbReaderProvider, usbReaderNative } from './usb-reader';

/**
 * This phone's card reader, whichever kind it is: Android talks to the reader over USB itself, an iPhone lets iOS do that. A build
 * has at most one of the two native modules, and an older or store build may have neither.
 */
export function cardReaderSupported(): boolean {
  return usbReaderNative() !== null || smartCardReaderNative() !== null;
}

/** Opens the reader plugged into the phone, telling `log` what happened. */
export async function openPhoneReader(log: (line: string) => void): Promise<CardReader> {
  const usb = usbReaderNative();
  if (usb !== null) return createUsbReaderProvider(usb, log).open();
  const iphone = smartCardReaderNative();
  if (iphone !== null) return createSmartCardProvider(iphone, log).open();
  throw new CardError('no_reader', 'this build has no card reader support');
}
