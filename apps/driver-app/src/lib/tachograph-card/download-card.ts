import {
  computeDigitalSignature,
  HASH,
  MAX_READ,
  performHashOfFile,
  readBinary,
  SIGNATURE_LENGTH,
  SW_END_OF_FILE,
  SW_FILE_NOT_FOUND,
  SW_NOT_OUR_KIND_OF_CARD,
  SW_OFFSET_OUTSIDE_FILE,
  SW_OK,
  SW_WRONG_LENGTH,
  SW1_WRONG_LE,
  selectApplication,
  selectFile,
  swText,
  TACHOGRAPH_AID,
  TACHOGRAPH_G2_AID,
  updateBinary,
} from './apdu';
import {
  APPLICATION_FILES,
  APPLICATION_IDENTIFICATION,
  FID,
  G2_APPLICATION_IDENTIFICATION,
  G2_CERTIFICATES,
  G2_FILES,
  G2_SIGN_CERTIFICATE,
  G2_STEPS,
  NO_APPLICATION_YET,
  parseAppIdentification,
  ROOT_FILES,
  TOTAL_STEPS,
  fidText,
  type AppIdentification,
  type CardFileSpec,
  type G2FileSpec,
} from './card-files';
import { curveIdentifier, signingProfile, type SigningProfile } from './certificate';
import { buildDdd, DATA, G2_DATA, G2_SIGNATURE, SIGNATURE, type DddRecord } from './ddd';
import { CardError } from './errors';
import { exchange, type CardReader } from './reader';

export interface DownloadProgress {
  /** Files done so far, and in all. */
  readonly step: number;
  readonly steps: number;
  /** The file being read now, in words. */
  readonly file: string;
}

export interface FileSummary {
  readonly fid: number;
  readonly name: string;
  readonly bytes: number;
  readonly signed: boolean;
  /** True when an optional file was not on the card. */
  readonly skipped: boolean;
  readonly generation: 1 | 2;
}

export interface DownloadResult {
  /** The download as a tachograph tool would save it: the card's files and their signatures, unaltered. */
  readonly ddd: Uint8Array;
  readonly files: readonly FileSummary[];
  /** The card's holder and card number are inside the file; nothing is read out of it here. */
  readonly startedAt: Date;
  /** True when the card also holds the second-generation application, and so the file holds both. */
  readonly secondGeneration: boolean;
  /** True when the card now records today as its last download, as the download protocol requires. */
  readonly markedOnCard: boolean;
}

export interface DownloadOptions {
  readonly onProgress?: (progress: DownloadProgress) => void;
  readonly signal?: AbortSignal;
  readonly now?: () => Date;
  /** Told what happened, for the reader log. Never anything from inside a file. */
  readonly log?: (line: string) => void;
}

/** The furthest into a file READ BINARY can start (15 bits of offset). */
const MAX_OFFSET = 0x7fff;

/**
 * Downloads a driver card through the reader and builds the download file, following the download protocol (Regulation (EU) 2016/799,
 * Annex 1C, Appendix 7): the two files at the top of the card; the first-generation application, each file with the card's hash and
 * signature where it signs one; on a newer card the second-generation application the same way, hashed and signed according to the
 * size of the card's key; and last, once everything has been read, today's date written to the card as its last download. The bytes
 * are kept exactly as the card gave them. Nothing is read out of them beyond what is needed to read the rest.
 */
export async function downloadDriverCard(
  reader: CardReader,
  options: DownloadOptions = {},
): Promise<DownloadResult> {
  const now = options.now ?? (() => new Date());
  const note = options.log ?? (() => undefined);
  const startedAt = now();
  const records: DddRecord[] = [];
  const summaries: FileSummary[] = [];
  let step = 0;
  // Assume a newer card until the card says otherwise: nearly every card in use is one.
  let steps = TOTAL_STEPS + G2_STEPS;

  const checkStop = () => {
    if (options.signal?.aborted === true) throw new CardError('cancelled', 'stopped');
  };
  const report = (file: string) => options.onProgress?.({ step, steps, file });

  async function send(command: Uint8Array) {
    checkStop();
    return exchange(reader, command);
  }

  /** Selects a file in the current application. False for an optional file the card lacks. */
  async function select(fid: number, optional: boolean): Promise<boolean> {
    const selected = await send(selectFile(fid));
    if (selected.sw === SW_OK) return true;
    if (selected.sw === SW_FILE_NOT_FOUND) {
      if (optional) return false;
      throw new CardError('file_missing', `file ${fidText(fid)} not found`);
    }
    throw new CardError('read_failed', `select ${fidText(fid)} answered ${swText(selected.sw)}`);
  }

  async function hash(fid: number, algorithm: number): Promise<void> {
    const hashed = await send(performHashOfFile(algorithm));
    if (hashed.sw !== SW_OK) {
      throw new CardError(
        'signature_failed',
        `hash of ${fidText(fid)} answered ${swText(hashed.sw)}`,
      );
    }
  }

  async function sign(fid: number, length: number): Promise<Uint8Array> {
    const signature = await send(computeDigitalSignature(length));
    if (signature.sw !== SW_OK) {
      throw new CardError(
        'signature_failed',
        `signature of ${fidText(fid)} answered ${swText(signature.sw)}`,
      );
    }
    if (signature.data.length !== length) {
      throw new CardError(
        'signature_failed',
        `signature of ${fidText(fid)} was ${signature.data.length} bytes`,
      );
    }
    return signature.data;
  }

  function readFailed(fid: number, at: number, sw: number): CardError {
    return new CardError('read_failed', `read of ${fidText(fid)} at ${at} answered ${swText(sw)}`);
  }

  /** Reads exactly `size` bytes of the selected file, in pieces. */
  async function readSized(fid: number, size: number): Promise<Uint8Array> {
    if (!Number.isInteger(size) || size < 1 || size > MAX_OFFSET) {
      throw new CardError('protocol', `file ${fidText(fid)} would be ${size} bytes`);
    }
    const data = new Uint8Array(size);
    let at = 0;
    while (at < size) {
      const want = Math.min(MAX_READ, size - at);
      const part = await send(readBinary(at, want));
      if (part.sw !== SW_OK || part.data.length === 0) throw readFailed(fid, at, part.sw);
      if (part.data.length > want) {
        throw new CardError('protocol', `read of ${fidText(fid)} gave more than was asked for`);
      }
      data.set(part.data, at);
      at += part.data.length;
    }
    return data;
  }

  /**
   * Reads the selected file to its end, whatever its size. A card refuses a read that runs past the end (`6700`, `6Cxx` or `6B00`),
   * so the length asked for is halved until even one byte is refused. Any other refusal is a failed read, never "the end".
   */
  async function readToEnd(fid: number): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    let at = 0;
    let want = MAX_READ;
    for (;;) {
      if (at > MAX_OFFSET) throw new CardError('protocol', `file ${fidText(fid)} does not end`);
      const part = await send(readBinary(at, want));
      if (part.data.length > want) {
        throw new CardError('protocol', `read of ${fidText(fid)} gave more than was asked for`);
      }
      if ((part.sw === SW_OK && part.data.length > 0) || part.sw === SW_END_OF_FILE) {
        parts.push(Uint8Array.from(part.data));
        at += part.data.length;
        if (part.sw === SW_END_OF_FILE) break;
        continue;
      }
      const pastTheEnd =
        part.sw === SW_OK ||
        part.sw === SW_WRONG_LENGTH ||
        part.sw === SW_OFFSET_OUTSIDE_FILE ||
        part.sw >> 8 === SW1_WRONG_LE;
      if (!pastTheEnd) throw readFailed(fid, at, part.sw);
      if (want === 1) break;
      want = Math.floor(want / 2);
    }
    if (at === 0) throw new CardError('read_failed', `file ${fidText(fid)} gave nothing`);
    const data = new Uint8Array(at);
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length;
    }
    return data;
  }

  function skip(fid: number, name: string, generation: 1 | 2): void {
    summaries.push({ fid, name, bytes: 0, signed: false, skipped: true, generation });
    step++;
  }

  function keep(
    spec: { fid: number; name: string },
    data: Uint8Array,
    signature: Uint8Array | undefined,
    generation: 1 | 2,
  ): void {
    records.push({ fid: spec.fid, appendix: generation === 1 ? DATA : G2_DATA, data });
    if (signature !== undefined) {
      records.push({
        fid: spec.fid,
        appendix: generation === 1 ? SIGNATURE : G2_SIGNATURE,
        data: signature,
      });
    }
    summaries.push({
      fid: spec.fid,
      name: spec.name,
      bytes: data.length,
      signed: signature !== undefined,
      skipped: false,
      generation,
    });
    step++;
  }

  /** A first-generation (or top of the card) file. Returns its bytes, or `undefined` for an optional file the card lacks. */
  async function readFile(
    spec: CardFileSpec,
    app: AppIdentification | undefined,
  ): Promise<Uint8Array | undefined> {
    report(spec.name);
    if (spec === ROOT_FILES[0]) {
      // The first file of a driver card is always there. A card that says it has no such file, or does not know the command, is
      // some other kind of card (a bank card, say), not a damaged driver card.
      const first = await send(selectFile(spec.fid));
      if (SW_NOT_OUR_KIND_OF_CARD.includes(first.sw)) {
        throw new CardError(
          'not_driver_card',
          `select ${fidText(spec.fid)} answered ${swText(first.sw)}`,
        );
      }
      if (first.sw !== SW_OK) throw readFailed(spec.fid, 0, first.sw);
    } else if (!(await select(spec.fid, spec.optional))) {
      skip(spec.fid, spec.name, 1);
      return undefined;
    }
    if (spec.signed) await hash(spec.fid, HASH.SHA1);
    const data = await readSized(spec.fid, spec.size(app ?? NO_APPLICATION_YET));
    const signature = spec.signed ? await sign(spec.fid, SIGNATURE_LENGTH) : undefined;
    keep(spec, data, signature, 1);
    return data;
  }

  /** A second-generation file, read to its end. `signing` is how this card signs; a file that is not signed needs none. */
  async function readG2File(
    spec: G2FileSpec,
    signing?: SigningProfile,
  ): Promise<Uint8Array | undefined> {
    report(spec.name);
    if (!(await select(spec.fid, spec.optional))) {
      skip(spec.fid, spec.name, 2);
      return undefined;
    }
    if (spec.signed && signing !== undefined) await hash(spec.fid, signing.hash);
    const data = await readToEnd(spec.fid);
    const signature =
      spec.signed && signing !== undefined
        ? await sign(spec.fid, signing.signatureLength)
        : undefined;
    keep(spec, data, signature, 2);
    return data;
  }

  async function openApplication(aid: Uint8Array): Promise<void> {
    const application = await send(selectApplication(aid));
    if (application.sw !== SW_OK) {
      throw new CardError(
        'not_driver_card',
        `application select answered ${swText(application.sw)}`,
      );
    }
  }

  /** Whether the card holds the second-generation application. Only a clear "no such thing" counts as no. */
  async function hasSecondGeneration(): Promise<boolean> {
    const answer = await send(selectApplication(TACHOGRAPH_G2_AID));
    if (answer.sw === SW_OK) return true;
    if (SW_NOT_OUR_KIND_OF_CARD.includes(answer.sw)) return false;
    throw new CardError(
      'read_failed',
      `second-generation application select answered ${swText(answer.sw)}`,
    );
  }

  async function readSecondGeneration(): Promise<void> {
    await openApplication(TACHOGRAPH_G2_AID);
    const certificate = await readG2File(G2_SIGN_CERTIFICATE);
    const signing = certificate === undefined ? undefined : signingProfile(certificate);
    if (signing === undefined) {
      throw new CardError(
        'protocol',
        `signing certificate not understood (curve ${(certificate && curveIdentifier(certificate)) ?? 'not found'})`,
      );
    }
    note(`second generation: the card signs on ${signing.curve}`);
    for (const spec of G2_CERTIFICATES) await readG2File(spec);

    const identification = await readG2File(G2_APPLICATION_IDENTIFICATION, signing);
    for (const spec of G2_FILES) {
      const data = await readG2File(spec, signing);
      // The biggest file, and the one that matters most: check it is at least the length the card's own counters say, so a read
      // that stopped early can never pass as a download.
      if (spec.fid === FID.DRIVER_ACTIVITY_DATA && data !== undefined) {
        const expected =
          identification !== undefined && identification.length >= 7
            ? (((identification[5] as number) << 8) | (identification[6] as number)) + 4
            : undefined;
        if (expected === undefined || data.length < expected) {
          throw new CardError(
            'read_failed',
            `driver activity was ${data.length} bytes, the card says ${expected ?? 'unknown'}`,
          );
        }
      }
    }
  }

  /**
   * Writes today's date into EF_Card_Download in each application: the download protocol requires it of whoever downloads a driver
   * card. Only after everything has been read, so a failed download never marks the card. A card that refuses does not undo the
   * download; the driver is told. Not stopped part way: by now the download is made.
   */
  async function markDownloaded(applications: readonly Uint8Array[]): Promise<boolean> {
    const seconds = Math.floor(now().getTime() / 1000);
    const date = Uint8Array.from([
      (seconds >>> 24) & 0xff,
      (seconds >>> 16) & 0xff,
      (seconds >>> 8) & 0xff,
      seconds & 0xff,
    ]);
    let all = true;
    for (const aid of applications) {
      try {
        for (const command of [
          selectApplication(aid),
          selectFile(FID.CARD_DOWNLOAD),
          updateBinary(0, date),
        ]) {
          const answer = await exchange(reader, command);
          if (answer.sw !== SW_OK) throw new Error(swText(answer.sw));
        }
      } catch (error) {
        note(`could not mark the download: ${error instanceof Error ? error.message : 'unknown'}`);
        all = false;
      }
    }
    return all;
  }

  try {
    checkStop();
    await reader.powerOn();

    for (const spec of ROOT_FILES) await readFile(spec, undefined);

    report('Tachograph application');
    const secondGeneration = await hasSecondGeneration();
    if (!secondGeneration) steps = TOTAL_STEPS;
    await openApplication(TACHOGRAPH_AID);

    const identification = await readFile(APPLICATION_IDENTIFICATION, undefined);
    const app = identification === undefined ? undefined : parseAppIdentification(identification);
    if (app === undefined)
      throw new CardError('protocol', 'application identification could not be read');
    if (app.cardType !== 1) throw new CardError('not_driver_card', `card type ${app.cardType}`);

    for (const spec of APPLICATION_FILES) await readFile(spec, app);

    if (secondGeneration) await readSecondGeneration();

    const markedOnCard = await markDownloaded(
      secondGeneration ? [TACHOGRAPH_AID, TACHOGRAPH_G2_AID] : [TACHOGRAPH_AID],
    );

    return { ddd: buildDdd(records), files: summaries, startedAt, secondGeneration, markedOnCard };
  } finally {
    await reader.powerOff().catch(() => undefined);
  }
}
