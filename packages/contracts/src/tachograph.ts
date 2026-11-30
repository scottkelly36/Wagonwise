import { z } from 'zod';

/**
 * Tachograph files: a copy of a driver card or a vehicle unit, kept unaltered for the firm. Sent from the driver app (a driver's own
 * card) or uploaded in the portal (either), and tracked so the office can see which downloads are coming due.
 *
 * The intervals are the ones GOV.UK gives operators ("Drivers' hours: goods vehicles", responsibilities of vehicle operators, checked
 * 2026-11-26): download a vehicle unit at least every 90 days and a driver card at least every 28 days, and be able to produce records
 * for 12 months. They are named here so there is one place to change them.
 */

/** The wording version a driver agreed to when sending a file; bumped when the notice in the app changes.
 * 2 (2026-11-30): it says WagonWise reads the file; 1 said it did not open it. */
export const TACHOGRAPH_WORDING_VERSION = 2;

export const tachographKindSchema = z.enum(['driver_card', 'vehicle_unit']);
export type TachographKind = z.infer<typeof tachographKindSchema>;

/** Days between downloads, at most. */
export const DOWNLOAD_EVERY_DAYS: Readonly<Record<TachographKind, number>> = {
  driver_card: 28,
  vehicle_unit: 90,
};

/** A download is "due soon" this many days before it must be done. */
export const DUE_SOON_DAYS = 7;

/** A firm keeps files for at least this long (months): the 12 months records must be producible for. */
export const MIN_RETENTION_MONTHS = 12;
export const MAX_RETENTION_MONTHS = 120;
export const DEFAULT_RETENTION_MONTHS = 12;

/** Largest file taken, in bytes. A driver card file is under a megabyte; a vehicle unit file is a few. Base64 adds a third, and the
 *  servers accept 10 MB bodies, so this leaves room. */
export const MAX_TACHOGRAPH_FILE_BYTES = 6_000_000;
const MAX_BASE64_CHARS = Math.ceil((MAX_TACHOGRAPH_FILE_BYTES * 4) / 3) + 8;

/** A date with no time, as `YYYY-MM-DD`. */
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export type DownloadState = 'no_file' | 'ok' | 'due_soon' | 'overdue';

export interface DownloadStatus {
  readonly state: DownloadState;
  /** The date the next download is due by; absent when no file has been received. */
  readonly dueOn?: string;
  /** Days until it is due; negative once overdue. Absent when no file has been received. */
  readonly daysLeft?: number;
}

const DAY_MS = 86_400_000;
const dayNumber = (isoDate: string): number =>
  Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);
const dateOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * Where a driver card or a vehicle unit stands on downloads, from the date of the latest file we hold. It says only what the files
 * we hold show: a download made and not sent to us is invisible, so this is a tracker, never a statement that anyone is up to date
 * with their duties. `today` is the UK calendar date.
 */
export function downloadStatus(
  kind: TachographKind,
  lastDownloadedOn: string | undefined,
  today: string,
): DownloadStatus {
  if (lastDownloadedOn === undefined) return { state: 'no_file' };
  const due = dayNumber(lastDownloadedOn) + DOWNLOAD_EVERY_DAYS[kind];
  const daysLeft = due - dayNumber(today);
  const state: DownloadState =
    daysLeft < 0 ? 'overdue' : daysLeft <= DUE_SOON_DAYS ? 'due_soon' : 'ok';
  return { state, dueOn: dateOf(due), daysLeft };
}

export const tachographCompanyParamsSchema = z.object({ companyId: z.string().min(1) });
/** `GET /staff/tachograph/companies/:companyId/history/:kind/:subjectId`: every file held for one driver card or one vehicle unit. */
export const tachographHistoryParamsSchema = z.object({
  companyId: z.string().min(1),
  kind: tachographKindSchema,
  subjectId: z.string().min(1),
});
export const tachographFileParamsSchema = z.object({
  companyId: z.string().min(1),
  fileId: z.uuid(),
});

/** `GET/PUT /staff/tachograph/companies/:companyId/settings`. */
export const tachographSettingsSchema = z.object({
  /** Whether drivers may send their card files from the app. Off until the firm chooses. */
  driversMaySend: z.boolean(),
  /** How long files are kept, in months. Never below the 12 months records must be producible for. */
  retentionMonths: z.number().int().min(MIN_RETENTION_MONTHS).max(MAX_RETENTION_MONTHS),
  /** Whether the office is emailed, and drivers who send files are pushed, when a download is coming due or overdue. On unless turned off. */
  remindersEnabled: z.boolean().default(true),
});
export type TachographSettingsDto = z.infer<typeof tachographSettingsSchema>;

const fileNameSchema = z.string().trim().min(1).max(200);
const dataSchema = z.base64().min(1).max(MAX_BASE64_CHARS);

/** `POST /staff/tachograph/companies/:companyId/files`: the office uploads a file from any download tool. */
export const uploadTachographFileRequestSchema = z
  .object({
    kind: tachographKindSchema,
    /** The driver whose card it is (a driver card file). */
    driverId: z.string().min(1).optional(),
    /** The company vehicle the unit is in (a vehicle unit file). */
    vehicleId: z.string().min(1).optional(),
    fileName: fileNameSchema,
    /** The day the download was made. Not read from the file. */
    downloadedOn: isoDateSchema,
    dataBase64: dataSchema,
  })
  .refine(
    (v) =>
      v.kind === 'driver_card'
        ? v.driverId !== undefined && v.vehicleId === undefined
        : v.vehicleId !== undefined && v.driverId === undefined,
    {
      message: 'a driver card file names a driver, and a vehicle unit file names a vehicle',
    },
  );
export type UploadTachographFileRequest = z.infer<typeof uploadTachographFileRequestSchema>;

/** `POST /tachograph/companies/:companyId/files`: a driver sends their own card file to a firm they drive for. */
export const sendMyTachographFileRequestSchema = z.object({
  fileName: fileNameSchema,
  downloadedOn: isoDateSchema,
  dataBase64: dataSchema,
  /** The notice the driver was shown. */
  wordingVersion: z.number().int().min(1).optional(),
});
export type SendMyTachographFileRequest = z.infer<typeof sendMyTachographFileRequestSchema>;

/** The answer to either upload. `duplicate` is true when the firm already held exactly this file, which is then left as it was. */
export const tachographStoredSchema = z.object({ duplicate: z.boolean() });

/** What a driver card file says about its card, read from the file when it was received. From the card file, not the legal record: a
 *  file that did not read has none. */
export const tachographCardInfoSchema = z.object({
  cardNumber: z.string(),
  /** As printed on the card: first names then surname. */
  holderName: z.string(),
  /** The day the card runs out. */
  expiresOn: isoDateSchema,
  /** Which generations of the card the file holds: `1`, `2` or `1,2`. */
  generations: z.enum(['1', '2', '1,2']),
});
export type TachographCardInfo = z.infer<typeof tachographCardInfoSchema>;

/** What a driver card file says about the activity on it, read from the file when it was received: the period it holds records for and
 *  the days in it the card was in use for driving, work or availability. From the card file, not the legal record. */
export const tachographActivityInfoSchema = z.object({
  /** The first day the file holds records for. */
  from: isoDateSchema,
  /** The last day the file holds records for. */
  to: isoDateSchema,
  /** Days in that period with driving, work or availability recorded with the card in a tachograph. */
  workDays: z.number().int().min(0),
});
export type TachographActivityInfo = z.infer<typeof tachographActivityInfoSchema>;

/** One file as the portal lists it (the bytes are fetched separately). */
export const tachographFileRowSchema = z.object({
  id: z.string(),
  kind: tachographKindSchema,
  driverId: z.string().optional(),
  vehicleId: z.string().optional(),
  fileName: z.string(),
  sizeBytes: z.number().int(),
  downloadedOn: isoDateSchema,
  receivedAt: z.iso.datetime(),
  /** Whether it came from the driver app or was uploaded by the office. */
  source: z.enum(['driver_app', 'office']),
  card: tachographCardInfoSchema.optional(),
  activity: tachographActivityInfoSchema.optional(),
});
export type TachographFileRow = z.infer<typeof tachographFileRowSchema>;

/** `GET /staff/tachograph/companies/:companyId/files`. `latest` is the newest file for each driver card and each vehicle unit;
 *  `recent` is the newest files of all. */
export const tachographFilesResponseSchema = z.object({
  latest: z.array(tachographFileRowSchema),
  recent: z.array(tachographFileRowSchema),
});
export type TachographFilesResponse = z.infer<typeof tachographFilesResponseSchema>;

/** Every file held for one driver card or one vehicle unit, newest download first. */
export const tachographHistoryResponseSchema = z.object({
  files: z.array(tachographFileRowSchema),
});
export type TachographHistoryResponse = z.infer<typeof tachographHistoryResponseSchema>;

/** The most days one request for a driver's activity covers. */
export const MAX_ACTIVITY_DAYS = 62;

const validDay = (isoDate: string): boolean => {
  const at = Date.parse(`${isoDate}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === isoDate;
};

/** `GET /staff/tachograph/companies/:companyId/activity/:driverId?from=&to=`. */
export const tachographActivityParamsSchema = z.object({
  companyId: z.string().min(1),
  driverId: z.string().min(1),
});
export const tachographActivityQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine(
    (q) =>
      validDay(q.from) &&
      validDay(q.to) &&
      q.from <= q.to &&
      (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / DAY_MS <
        MAX_ACTIVITY_DAYS,
    { message: `from and to are days, from not after to, at most ${MAX_ACTIVITY_DAYS} days` },
  );
export type TachographActivityQuery = z.infer<typeof tachographActivityQuerySchema>;

export const tachographActivityStateSchema = z.enum([
  'drive',
  'work',
  'available',
  'rest',
  'unknown',
]);
export type TachographActivityState = z.infer<typeof tachographActivityStateSchema>;

/** A stretch of one day, in minutes from midnight UTC. `manual`: the card was out and the driver entered it by hand. */
export const tachographDaySegmentSchema = z.object({
  from: z.number().int().min(0).max(1440),
  to: z.number().int().min(0).max(1440),
  state: tachographActivityStateSchema,
  manual: z.boolean(),
  /** For a stretch of driving: the limits it is past. Left out when none. */
  exceeds: z.array(z.enum(['continuous_driving', 'daily_driving'])).optional(),
});
export type TachographDaySegment = z.infer<typeof tachographDaySegmentSchema>;

/** One day of a driver card, read from the card files held. `segments` is null for a day whose times did not read cleanly. From the card
 *  file, not the legal record. */
export const tachographActivityDaySchema = z.object({
  date: isoDateSchema,
  distanceKm: z.number().int().min(0),
  /** The file the day was read from, and the card number in it when that read. */
  fileId: z.string(),
  cardNumber: z.string().optional(),
  segments: z.array(tachographDaySegmentSchema).nullable(),
});
export type TachographActivityDay = z.infer<typeof tachographActivityDaySchema>;
/** One possible infringement of a driving limit, worked out from the card files: not the legal record, and not a finding that anyone broke
 *  a rule. `date` and `minute` are where driving went past the limit (for a week, the Monday). */
export const tachographFindingSchema = z.object({
  kind: z.enum([
    'continuous_driving',
    'daily_driving',
    'weekly_driving',
    'fortnightly_driving',
    'daily_rest',
    'reduced_daily_rests',
    'weekly_rest',
    'domestic_daily_driving',
    'domestic_duty',
  ]),
  date: isoDateSchema,
  minute: z.number().int().min(0).max(1439),
  /**
   * The driving in the stretch without a break, between daily rests, in the week, or in the two weeks. For the rest kinds: the longest
   * rest that could be seen (`daily_rest`), the time seen since the last weekly rest ended (`weekly_rest`), or how many reduced daily
   * rests there have been, a count and not minutes (`reduced_daily_rests`). For the GB domestic kinds: the driving
   * (`domestic_daily_driving`) or the time on duty (`domestic_duty`) in the working day.
   */
  minutes: z.number().int().min(0),
  limitMinutes: z.number().int().min(0),
});
export type TachographFinding = z.infer<typeof tachographFindingSchema>;

/** The driving the card files hold for one fixed week (Monday to Sunday, UTC). */
export const tachographWeekSchema = z.object({
  weekStart: isoDateSchema,
  drivingMinutes: z.number().int().min(0),
  daysWithRecords: z.number().int().min(0).max(7),
});
export type TachographWeek = z.infer<typeof tachographWeekSchema>;

/**
 * Which drivers' hours rules a driver's card is checked against: the assimilated EU rules (most goods vehicles over 3.5 tonnes, the
 * default), the GB domestic rules for goods vehicles, or the domestic rules for a goods vehicle of 3.5 tonnes or under on the kinds of
 * work that are not held to the duty limit (inspection, repair, maintenance, installation, commercial travelling and so on).
 */
export const tachographRuleSetSchema = z.enum([
  'assimilated',
  'gb_domestic',
  'gb_domestic_light_goods',
]);
export type TachographRuleSet = z.infer<typeof tachographRuleSetSchema>;

/** `PUT /staff/tachograph/companies/:companyId/drivers/:driverId/rules`. */
export const tachographDriverRulesRequestSchema = z.object({ ruleSet: tachographRuleSetSchema });
export type TachographDriverRulesRequest = z.infer<typeof tachographDriverRulesRequestSchema>;
export const tachographDriverRulesResponseSchema = tachographDriverRulesRequestSchema;
export type TachographDriverRulesResponse = TachographDriverRulesRequest;

/**
 * For a driver on the GB domestic rules: how the working days that start in the days asked for were dealt with. A result with no findings
 * can mean nothing was judged: `notJudged` working days have a start that is not known, so they were not checked at all, and `exempt`
 * ones fall in a week with no day certainly over 4 hours of driving.
 */
export const tachographWorkingDaysSchema = z.object({
  judged: z.number().int().min(0),
  exempt: z.number().int().min(0),
  notJudged: z.number().int().min(0),
});
export type TachographWorkingDays = z.infer<typeof tachographWorkingDaysSchema>;

export const tachographActivityResponseSchema = z.object({
  /** The rules the findings were worked out against, the driver's setting. */
  ruleSet: tachographRuleSetSchema.default('assimilated'),
  /** Oldest day first; only days a file holds a record for. */
  days: z.array(tachographActivityDaySchema),
  /** Possible infringements starting in these days, and weeks and fortnights that touch them. Empty means none were found, not that none occurred. */
  findings: z.array(tachographFindingSchema),
  weeks: z.array(tachographWeekSchema),
  /** Only for the GB domestic rules. */
  workingDays: tachographWorkingDaysSchema.optional(),
});
export type TachographActivityResponse = z.infer<typeof tachographActivityResponseSchema>;

/** `GET /staff/tachograph/companies/:companyId/files/:fileId`: the file exactly as it was received, base64 over JSON. */
export const tachographFileDownloadSchema = z.object({
  fileName: z.string(),
  dataBase64: z.string(),
  sha256: z.string(),
});
export type TachographFileDownload = z.infer<typeof tachographFileDownloadSchema>;

/** `GET /tachograph/mine`: for each firm the driver drives for, whether the firm takes card files from the app, and the date of the
 *  driver's latest file sent to it. */
export const tachographMineRowSchema = z.object({
  companyId: z.string(),
  companyName: z.string(),
  firmEnabled: z.boolean(),
  lastDownloadedOn: isoDateSchema.optional(),
});
export type TachographMineRow = z.infer<typeof tachographMineRowSchema>;
export const tachographMineResponseSchema = z.object({
  companies: z.array(tachographMineRowSchema),
});
export type TachographMineResponse = z.infer<typeof tachographMineResponseSchema>;
