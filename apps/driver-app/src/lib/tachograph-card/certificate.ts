/**
 * Reads just enough of a second-generation card's signing certificate to know how it signs: which curve its key is on. The hash and
 * the length of the signature both follow from the key's size (Appendix 11, CSM_50 and CSM_233). Nothing else in the certificate is
 * looked at, and nothing here checks that the certificate is genuine.
 *
 * The structure (Appendix 11, table 4): 7F21 { 7F4E { ... 7F49 { 06 curve, 86 point } ... } 5F37 signature }.
 */

import { HASH } from './apdu';

export interface SigningProfile {
  readonly curve: string;
  /** The algorithm byte for PERFORM HASH OF FILE. */
  readonly hash: number;
  /** The signature is the two numbers r and s side by side, each as long as the key. */
  readonly signatureLength: number;
}

const profile = (curve: string, hash: number, signatureLength: number): SigningProfile => ({
  curve,
  hash,
  signatureLength,
});

/** The curves the regulation allows (table 1), by their object identifiers as encoded (RFC 5480 and RFC 5639). */
const CURVES: Readonly<Record<string, SigningProfile>> = {
  '2a8648ce3d030107': profile('NIST P-256', HASH.SHA256, 64),
  '2b2403030208010107': profile('brainpoolP256r1', HASH.SHA256, 64),
  '2b81040022': profile('NIST P-384', HASH.SHA384, 96),
  '2b240303020801010b': profile('brainpoolP384r1', HASH.SHA384, 96),
  '2b240303020801010d': profile('brainpoolP512r1', HASH.SHA512, 128),
  '2b81040023': profile('NIST P-521', HASH.SHA512, 132),
};

interface Tlv {
  readonly tag: number;
  readonly value: Uint8Array;
}

/** The data objects one after another in `bytes`. Stops at the first thing that does not fit (padding at the end of a file). */
function readTlvs(bytes: Uint8Array): Tlv[] {
  const out: Tlv[] = [];
  let at = 0;
  while (at < bytes.length) {
    let tag = bytes[at++] as number;
    if (tag === 0x00) break;
    // A tag whose low five bits are all set continues into the next byte.
    if ((tag & 0x1f) === 0x1f) {
      if (at >= bytes.length) break;
      tag = (tag << 8) | (bytes[at++] as number);
    }
    if (at >= bytes.length) break;
    let length = bytes[at++] as number;
    if (length === 0x81 || length === 0x82) {
      const count = length & 0x0f;
      if (at + count > bytes.length) break;
      length = 0;
      for (let i = 0; i < count; i++) length = (length << 8) | (bytes[at++] as number);
    } else if (length > 0x7f) {
      break;
    }
    if (at + length > bytes.length) break;
    out.push({ tag, value: bytes.subarray(at, at + length) });
    at += length;
  }
  return out;
}

const find = (bytes: Uint8Array | undefined, tag: number): Uint8Array | undefined =>
  bytes === undefined ? undefined : readTlvs(bytes).find((t) => t.tag === tag)?.value;

/** The curve's object identifier as hex, for the log when it is one we do not know. `undefined` if this is not a certificate. */
export function curveIdentifier(certificate: Uint8Array): string | undefined {
  const oid = find(find(find(find(certificate, 0x7f21), 0x7f4e), 0x7f49), 0x06);
  return oid === undefined
    ? undefined
    : [...oid].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** How the card with this signing certificate hashes and signs, or `undefined` if the certificate is not one we understand. */
export function signingProfile(certificate: Uint8Array): SigningProfile | undefined {
  const oid = curveIdentifier(certificate);
  return oid === undefined ? undefined : CURVES[oid];
}

/** The curve identifiers by name, for a pretend card to build its certificate with. */
export const CURVE_IDENTIFIERS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(CURVES).map(([oid, p]) => [p.curve, oid]),
);
