import type {
  CompanyId,
  DriverId,
  FileKind,
  FileSummary,
  FirmSettings,
  NewFile,
  RuleSet,
  StaffId,
  StoredFile,
} from '../domain/tachograph.js';

/** Who a signed-in staff account is, as far as tachograph files care. */
export type StaffCaller =
  | { readonly kind: 'platform' }
  | {
      readonly kind: 'fleet';
      readonly companyId: CompanyId;
      readonly privileges: readonly string[];
    };

export interface CallerDirectory {
  /** `null` for an unknown or removed account. */
  getCaller(staffId: StaffId): Promise<StaffCaller | null>;
}

/** A driver's own identifier, for the `driver` data scope. Supplied by composition over identity. */
export interface DriverIdentityDirectory {
  getIdentifier(driverId: DriverId): Promise<string | null>;
}

/** The companies a driver is an active member of, with their names. Supplied by composition over fleet. */
export interface DriverCompanies {
  activeCompanies(
    driverId: DriverId,
    identifier: string,
  ): Promise<readonly { readonly id: CompanyId; readonly name: string }[]>;
}

/** Who and what belongs to a company. Supplied by composition over fleet. Reads in the caller's own data scope. */
export interface CompanyRoster {
  isActiveDriver(companyId: CompanyId, driverId: string): Promise<boolean>;
  hasVehicle(companyId: CompanyId, vehicleId: string): Promise<boolean>;
}

/** Whether a company's account is paused. Supplied by composition over `companies`. A paused firm takes nothing from drivers. */
export interface CompanyAccounts {
  /** The company's name when it is paused, else `null`. */
  pausedCompanyName(companyId: CompanyId): Promise<string | null>;
}

export interface SettingsRepository {
  get(companyId: CompanyId): Promise<FirmSettings>;
  set(companyId: CompanyId, settings: FirmSettings, by: StaffId, at: Date): Promise<void>;
}

/** Which drivers' hours rules each driver's card is checked against. A driver nobody has set is on the assimilated EU rules. */
export interface DriverRulesRepository {
  get(companyId: CompanyId, driverId: DriverId): Promise<RuleSet>;
  set(
    companyId: CompanyId,
    driverId: DriverId,
    ruleSet: RuleSet,
    by: StaffId,
    at: Date,
  ): Promise<void>;
}

export interface FileRepository {
  /** `duplicate` when the company already holds exactly these bytes (nothing is changed). */
  add(file: NewFile): Promise<'added' | 'duplicate'>;
  /** The newest file for each driver card and each vehicle unit of the company. */
  latestPerSubject(companyId: CompanyId): Promise<FileSummary[]>;
  /** The company's newest files of all, newest first. */
  recent(companyId: CompanyId, limit: number): Promise<FileSummary[]>;
  /** Every file the company holds for one driver card or one vehicle unit, newest download first, up to `limit`. */
  forSubject(
    companyId: CompanyId,
    kind: FileKind,
    subjectId: string,
    limit: number,
  ): Promise<FileSummary[]>;
  /**
   * A driver's card files, with their bytes, that could hold the days from `from` to `to` (`YYYY-MM-DD`): those whose period overlaps
   * them, and any that did not read for their dates (kept before the dates were read, or damaged). Newest download first, at most `limit`.
   */
  cardFilesFor(
    companyId: CompanyId,
    driverId: DriverId,
    from: string,
    to: string,
    limit: number,
  ): Promise<StoredFile[]>;
  find(companyId: CompanyId, fileId: string): Promise<StoredFile | null>;
  remove(companyId: CompanyId, fileId: string): Promise<boolean>;
  /** The day of the driver's newest card file held by the company. Reads in the driver's own scope. */
  latestCardDay(companyId: CompanyId, driverId: DriverId): Promise<string | undefined>;
  /** Deletes files older than each company's retention (12 months unless the firm chose longer); says how many went. */
  deleteExpired(now: Date): Promise<number>;
}

/** One reminder, as it is recorded so it is sent once. */
export interface ReminderClaim {
  readonly companyId: CompanyId;
  readonly kind: 'driver_card' | 'vehicle_unit';
  readonly subjectId: string;
  readonly downloadedOn: string;
  readonly stage: string;
}

export interface ReminderLog {
  /** Records the reminder; false when it was already sent (or is being sent), so it is not sent twice. */
  claim(claim: ReminderClaim, at: Date): Promise<boolean>;
  /** Gives claims back after a failed send, so the next pass tries again. */
  release(claims: readonly ReminderClaim[]): Promise<void>;
  /** Forgets reminders recorded before the given time. */
  deleteOlderThan(before: Date): Promise<number>;
}

/** Names for the email. Supplied by composition over fleet and identity; each opens its own data scope as needed. */
export interface ReminderDirectory {
  driverName(driverId: string): Promise<string>;
  vehicleName(companyId: CompanyId, vehicleId: string): Promise<string>;
}

/** Sends a push to every phone a driver has registered; says how many phones there are and how many took it. Supplied by composition over identity. */
export interface DriverPusher {
  push(
    driverId: string,
    message: { title: string; body: string },
  ): Promise<{ devices: number; accepted: number }>;
}

export interface Mailer {
  send(to: string, subject: string, text: string): Promise<void>;
}
