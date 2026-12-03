import {
  HASH,
  SW_CONDITIONS_NOT_SATISFIED,
  SW_FILE_NOT_FOUND,
  SW_OFFSET_OUTSIDE_FILE,
  SW_OK,
  SW_WRONG_LENGTH,
  TACHOGRAPH_AID,
  TACHOGRAPH_G2_AID,
} from './apdu';
import {
  APPLICATION_FILES,
  APPLICATION_IDENTIFICATION,
  FID,
  G2_APPLICATION_IDENTIFICATION,
  G2_CERTIFICATES,
  G2_FILES,
  G2_SIGN_CERTIFICATE,
  ROOT_FILES,
  type AppIdentification,
} from './card-files';
import { CURVE_IDENTIFIERS, signingProfile } from './certificate';
import { CardError } from './errors';
import type { CardReader } from './reader';

export interface SimulatedCardOptions {
  /** No card in the reader: `powerOn` rejects. */
  readonly noCard?: boolean;
  /** The card is taken out after this many commands. */
  readonly removeAfterCommands?: number;
  /** Files the card does not have (to try an older card without the optional file, or a damaged one). */
  readonly missing?: readonly number[];
  /** Answer like a T=0 card: data waiting is announced (`61xx`) and collected with GET RESPONSE. */
  readonly t0?: boolean;
  /** The card type byte: 1 is a driver card, 2 a workshop card. */
  readonly cardType?: number;
  /** Refuse to hash or sign (a card that will not sign). */
  readonly refuseSigning?: boolean;
  /** Counters that size the files; the defaults are the usual first-generation values. */
  readonly counters?: Partial<AppIdentification>;
  /** A newer card: version 1 or version 2 of the second generation. Without it the card is first generation only. */
  readonly secondGeneration?: 'v1' | 'v2';
  /** The curve a newer card's key is on, by name; or an object identifier (hex) nothing knows. */
  readonly curve?: string;
  /** Answer a read past the end with `6Cxx` (the exact length) where the default is `6700`. Both are allowed. */
  readonly saysExactLength?: boolean;
  /** Refuse to record the date of the download. */
  readonly refuseUpdate?: boolean;
}

const DEFAULT_COUNTERS: Omit<AppIdentification, 'cardType'> = {
  eventsPerType: 6,
  faultsPerType: 12,
  activityStructureLength: 13776,
  vehicleRecords: 200,
  placeRecords: 84,
};

/** The files only version 2 cards have. */
const VERSION_2_ONLY: readonly number[] = [
  FID.APPLICATION_IDENTIFICATION_V2,
  FID.PLACES_AUTHENTICATION,
  FID.GNSS_PLACES_AUTHENTICATION,
  FID.BORDER_CROSSINGS,
  FID.LOAD_UNLOAD_OPERATIONS,
  FID.LOAD_TYPE_ENTRIES,
];

/** A repeatable stream of bytes from a seed, so the same fake card is the same every run. */
function bytesFor(seed: number, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let x = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < length; i++) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    out[i] = x & 0xff;
  }
  return out;
}

const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

const fromHex = (text: string): number[] =>
  (text.match(/../g) ?? []).map((pair) => parseInt(pair, 16));

/** One data object: tag, length, value. */
function tlv(tag: number[], value: readonly number[]): number[] {
  const length =
    value.length < 0x80
      ? [value.length]
      : value.length < 0x100
        ? [0x81, value.length]
        : [0x82, value.length >> 8, value.length & 0xff];
  return [...tag, ...length, ...value];
}

/** An invented certificate with the real layout, naming the curve; its "keys" and "signature" are random bytes. */
export function simulatedCertificate(curveHex: string, seed: number): Uint8Array {
  const publicKey = tlv(
    [0x7f, 0x49],
    [...tlv([0x06], fromHex(curveHex)), ...tlv([0x86], [0x04, ...bytesFor(seed, 64)])],
  );
  const body = tlv(
    [0x7f, 0x4e],
    [
      ...tlv([0x5f, 0x29], [0x00]),
      ...tlv([0x42], [...bytesFor(seed + 1, 8)]),
      ...tlv([0x5f, 0x4c], [...bytesFor(seed + 2, 7)]),
      ...publicKey,
      ...tlv([0x5f, 0x20], [...bytesFor(seed + 3, 8)]),
      ...tlv([0x5f, 0x25], [0, 0, 0, 1]),
      ...tlv([0x5f, 0x24], [0x7f, 0, 0, 0]),
    ],
  );
  return Uint8Array.from(
    tlv([0x7f, 0x21], [...body, ...tlv([0x5f, 0x37], [...bytesFor(seed + 4, 64)])]),
  );
}

interface Application {
  readonly files: Map<number, Uint8Array>;
  readonly generation: 1 | 2;
}

/**
 * A stand-in for a driver card behind a reader, speaking the same commands (select, read binary, hash, sign, update binary) and
 * answering with the status words the card specification gives, for building and testing the download with no reader and no card.
 * Everything on it is invented: the data is random bytes, the holder is "SIMULATED", and the signatures and certificates are fake. It
 * proves the download logic and the file layout hang together; it does NOT prove a real card or reader behaves the same, and nothing
 * it holds is a real person's record. It was written from the same specification as the code, so it finds our mistakes and not a
 * misreading of the specification.
 */
export class SimulatedCard implements CardReader {
  /** Every command received, so a test can see the exact sequence. */
  readonly log: Uint8Array[] = [];
  readonly #options: SimulatedCardOptions;
  readonly #root = new Map<number, Uint8Array>();
  readonly #first: Application = { files: new Map(), generation: 1 };
  readonly #second: Application | undefined;
  readonly #curveHex: string;
  #powered = false;
  #application: Application | undefined;
  #selected: number | undefined;
  #hashed: { fid: number; generation: 1 | 2 } | undefined;
  #pending: Uint8Array | undefined;
  #commands = 0;

  constructor(options: SimulatedCardOptions = {}) {
    this.#options = options;
    const counters: AppIdentification = {
      cardType: options.cardType ?? 1,
      ...DEFAULT_COUNTERS,
      ...options.counters,
    };
    const named = options.curve ?? 'brainpoolP256r1';
    this.#curveHex = CURVE_IDENTIFIERS[named] ?? named;
    const missing = new Set(options.missing ?? []);
    const add = (files: Map<number, Uint8Array>, fid: number, data: Uint8Array) => {
      if (!missing.has(fid)) files.set(fid, data);
    };

    for (const spec of ROOT_FILES)
      add(this.#root, spec.fid, bytesFor(spec.fid, spec.size(counters)));
    add(this.#first.files, APPLICATION_IDENTIFICATION.fid, this.#identificationCounters(counters));
    for (const spec of APPLICATION_FILES) {
      const data =
        spec.fid === FID.IDENTIFICATION ? this.#holder() : bytesFor(spec.fid, spec.size(counters));
      add(this.#first.files, spec.fid, data);
    }
    add(this.#first.files, FID.CARD_DOWNLOAD, new Uint8Array(4));

    if (options.secondGeneration === undefined) return;
    const second: Application = { files: new Map(), generation: 2 };
    this.#second = second;
    add(second.files, G2_SIGN_CERTIFICATE.fid, simulatedCertificate(this.#curveHex, 101));
    for (const spec of G2_CERTIFICATES) {
      add(second.files, spec.fid, simulatedCertificate(this.#curveHex, spec.fid));
    }
    add(second.files, G2_APPLICATION_IDENTIFICATION.fid, this.#identificationCountersG2(counters));
    for (const spec of G2_FILES) {
      if (options.secondGeneration === 'v1' && VERSION_2_ONLY.includes(spec.fid)) continue;
      add(second.files, spec.fid, this.#secondData(spec.fid, counters));
    }
    add(second.files, FID.CARD_DOWNLOAD, new Uint8Array(4));
  }

  /** Sizes of every shape: whole multiples of a read, one byte over, and tiny. */
  #secondData(fid: number, c: AppIdentification): Uint8Array {
    if (fid === FID.DRIVER_ACTIVITY_DATA) return bytesFor(fid + 7, c.activityStructureLength + 4);
    if (fid === FID.IDENTIFICATION) return this.#holder();
    const sizes: Readonly<Record<number, number>> = {
      [FID.DRIVING_LICENCE_INFO]: 53,
      [FID.EVENTS_DATA]: 3168,
      [FID.FAULTS_DATA]: 1152,
      [FID.VEHICLES_USED]: 9602,
      [FID.PLACES]: 2354,
      [FID.CURRENT_USAGE]: 19,
      [FID.CONTROL_ACTIVITY_DATA]: 46,
      [FID.SPECIFIC_CONDITIONS]: 562,
      [FID.VEHICLE_UNITS_USED]: 2002,
      [FID.GNSS_PLACES]: 6050,
      [FID.APPLICATION_IDENTIFICATION_V2]: 8,
      [FID.PLACES_AUTHENTICATION]: 400,
      [FID.GNSS_PLACES_AUTHENTICATION]: 1,
      [FID.BORDER_CROSSINGS]: 201,
      [FID.LOAD_UNLOAD_OPERATIONS]: 32482,
      [FID.LOAD_TYPE_ENTRIES]: 202,
    };
    return bytesFor(fid + 7, sizes[fid] ?? 200);
  }

  /** The ten bytes whose counters size the other files. */
  #identificationCounters(c: AppIdentification): Uint8Array {
    return Uint8Array.from([
      c.cardType,
      0x00,
      0x01,
      c.eventsPerType,
      c.faultsPerType,
      (c.activityStructureLength >> 8) & 0xff,
      c.activityStructureLength & 0xff,
      (c.vehicleRecords >> 8) & 0xff,
      c.vehicleRecords & 0xff,
      c.placeRecords,
    ]);
  }

  /** The second-generation identification: the same first seven bytes, then its own counters. */
  #identificationCountersG2(c: AppIdentification): Uint8Array {
    const data = new Uint8Array(17);
    data.set(this.#identificationCounters(c).subarray(0, 7), 0);
    data[1] = 0x01;
    return data;
  }

  /** The card and holder details: an invented card number and holder, so no real person's name is ever used. */
  #holder(): Uint8Array {
    const data = bytesFor(FID.IDENTIFICATION, 143);
    data.fill(0x20);
    data.set(ascii('SIMULATED000001'), 0);
    data.set(ascii('SIMULATED'), 65);
    data.set(ascii('DRIVER'), 101);
    return data;
  }

  /** The bytes of a file as the card holds them, for a test to compare a download with. */
  fileBytes(fid: number, generation: 1 | 2 = 1): Uint8Array | undefined {
    if (generation === 2) return this.#second?.files.get(fid);
    return this.#root.get(fid) ?? this.#first.files.get(fid);
  }

  powerOn(): Promise<Uint8Array> {
    if (this.#options.noCard === true) return Promise.reject(new CardError('no_card', 'no card'));
    this.#powered = true;
    this.#application = undefined;
    this.#selected = undefined;
    this.#hashed = undefined;
    // A plausible answer-to-reset for a T=0 card: 3B then a few bytes. Invented.
    return Promise.resolve(Uint8Array.from([0x3b, 0xdf, 0x95, 0x00, 0x81, 0x31]));
  }

  powerOff(): Promise<void> {
    this.#powered = false;
    return Promise.resolve();
  }

  transmit(command: Uint8Array): Promise<Uint8Array> {
    if (!this.#powered) return Promise.reject(new CardError('no_card', 'card is off'));
    this.#commands++;
    this.log.push(Uint8Array.from(command));
    const removeAfter = this.#options.removeAfterCommands;
    if (removeAfter !== undefined && this.#commands > removeAfter) {
      return Promise.reject(new CardError('card_removed', 'card removed'));
    }
    return Promise.resolve(this.#answer(command));
  }

  #sw(sw: number, data: Uint8Array = new Uint8Array()): Uint8Array {
    const out = new Uint8Array(data.length + 2);
    out.set(data, 0);
    out[data.length] = (sw >> 8) & 0xff;
    out[data.length + 1] = sw & 0xff;
    return out;
  }

  /** Data back from a command: straight away, or, for a T=0 card, announced and collected with GET RESPONSE. */
  #reply(data: Uint8Array): Uint8Array {
    if (this.#options.t0 === true && data.length > 0) {
      this.#pending = data;
      return this.#sw(0x6100 | (data.length & 0xff));
    }
    return this.#sw(SW_OK, data);
  }

  /** The files that can be selected now: the top of the card before an application is selected, then only that application's. */
  #current(): Map<number, Uint8Array> {
    return this.#application?.files ?? this.#root;
  }

  #answer(c: Uint8Array): Uint8Array {
    const [cla, ins, p1, p2] = c;
    // GET RESPONSE
    if (cla === 0x00 && ins === 0xc0) {
      const data = this.#pending ?? new Uint8Array();
      this.#pending = undefined;
      return this.#sw(SW_OK, data);
    }
    // SELECT
    if (cla === 0x00 && ins === 0xa4) {
      const lc = c[4] as number;
      const body = c.subarray(5, 5 + lc);
      if (p1 === 0x04) {
        const is = (aid: Uint8Array) =>
          body.length === aid.length && body.every((b, i) => b === aid[i]);
        const application = is(TACHOGRAPH_AID)
          ? this.#first
          : is(TACHOGRAPH_G2_AID)
            ? this.#second
            : undefined;
        if (application === undefined) return this.#sw(SW_FILE_NOT_FOUND);
        this.#application = application;
        this.#selected = undefined;
        this.#hashed = undefined;
        return this.#sw(SW_OK);
      }
      if (p1 === 0x02) {
        const fid = ((body[0] as number) << 8) | (body[1] as number);
        if (!this.#current().has(fid)) return this.#sw(SW_FILE_NOT_FOUND);
        this.#selected = fid;
        this.#hashed = undefined;
        return this.#sw(SW_OK);
      }
      return this.#sw(0x6a86);
    }
    const file = this.#selected === undefined ? undefined : this.#current().get(this.#selected);
    // READ BINARY
    if (cla === 0x00 && ins === 0xb0) {
      if (file === undefined) return this.#sw(0x6986); // no current file
      if ((p1 as number) & 0x80) return this.#sw(0x6a86);
      const offset = (((p1 as number) & 0x7f) << 8) | (p2 as number);
      if (offset > file.length) return this.#sw(SW_OFFSET_OUTSIDE_FILE);
      const le = (c[4] as number) === 0 ? 256 : (c[4] as number);
      if (offset + le > file.length) {
        const left = file.length - offset;
        return this.#options.saysExactLength === true && left > 0 && left < 256
          ? this.#sw(0x6c00 | left)
          : this.#sw(SW_WRONG_LENGTH);
      }
      return this.#reply(file.subarray(offset, offset + le));
    }
    // UPDATE BINARY: only the date of the last download can be written without authenticating.
    if (cla === 0x00 && ins === 0xd6) {
      if (file === undefined) return this.#sw(0x6986);
      if (this.#selected !== FID.CARD_DOWNLOAD || this.#options.refuseUpdate === true) {
        return this.#sw(0x6982);
      }
      const offset = (((p1 as number) & 0x7f) << 8) | (p2 as number);
      const data = c.subarray(5, 5 + (c[4] as number));
      if (offset + data.length > file.length) return this.#sw(SW_WRONG_LENGTH);
      file.set(data, offset);
      return this.#sw(SW_OK);
    }
    // PERFORM HASH OF FILE
    if (cla === 0x80 && ins === 0x2a && p1 === 0x90) {
      const application = this.#application;
      if (this.#options.refuseSigning === true || this.#selected === undefined || !application) {
        return this.#sw(SW_CONDITIONS_NOT_SATISFIED);
      }
      const wanted = application.generation === 1 ? HASH.SHA1 : this.#signing()?.hash;
      if (p2 !== wanted) return this.#sw(0x6a86);
      this.#hashed = { fid: this.#selected, generation: application.generation };
      return this.#sw(SW_OK);
    }
    // PSO: COMPUTE DIGITAL SIGNATURE
    if (cla === 0x00 && ins === 0x2a && p1 === 0x9e && p2 === 0x9a) {
      if (this.#hashed === undefined) return this.#sw(SW_CONDITIONS_NOT_SATISFIED);
      const { fid, generation } = this.#hashed;
      const signature = this.signatureFor(fid, generation);
      if (c[4] !== signature.length) return this.#sw(SW_WRONG_LENGTH);
      this.#hashed = undefined;
      return this.#reply(signature);
    }
    return this.#sw(0x6d00);
  }

  #signing() {
    return signingProfile(simulatedCertificate(this.#curveHex, 101));
  }

  /** The fake signature the card gives for a file, tied to the file, so a test can see a signature follows its own file. */
  signatureFor(fid: number, generation: 1 | 2 = 1): Uint8Array {
    const length = generation === 1 ? 128 : (this.#signing()?.signatureLength ?? 64);
    return bytesFor(fid + 0x10000 * generation, length);
  }
}
