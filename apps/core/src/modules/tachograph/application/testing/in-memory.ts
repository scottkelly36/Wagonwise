import {
  DEFAULT_RULE_SET,
  DEFAULT_SETTINGS,
  type CompanyId,
  type DriverId,
  type FileKind,
  type FileSummary,
  type FirmSettings,
  type NewFile,
  type RuleSet,
  type StaffId,
  type StoredFile,
} from '../../domain/tachograph.js';
import type {
  CompanyRoster,
  DriverCompanies,
  DriverPusher,
  DriverRulesRepository,
  FileRepository,
  Mailer,
  ReminderClaim,
  ReminderDirectory,
  ReminderLog,
  SettingsRepository,
} from '../ports.js';

export class InMemorySettings implements SettingsRepository {
  readonly byCompany = new Map<CompanyId, FirmSettings>();

  get(companyId: CompanyId): Promise<FirmSettings> {
    return Promise.resolve(this.byCompany.get(companyId) ?? DEFAULT_SETTINGS);
  }

  set(companyId: CompanyId, settings: FirmSettings, _by: StaffId, _at: Date): Promise<void> {
    this.byCompany.set(companyId, settings);
    return Promise.resolve();
  }
}

export class InMemoryDriverRules implements DriverRulesRepository {
  readonly byDriver = new Map<string, RuleSet>();

  get(companyId: CompanyId, driverId: DriverId): Promise<RuleSet> {
    return Promise.resolve(this.byDriver.get(`${companyId}|${driverId}`) ?? DEFAULT_RULE_SET);
  }

  set(
    companyId: CompanyId,
    driverId: DriverId,
    ruleSet: RuleSet,
    _by: StaffId,
    _at: Date,
  ): Promise<void> {
    this.byDriver.set(`${companyId}|${driverId}`, ruleSet);
    return Promise.resolve();
  }
}

export class InMemoryFiles implements FileRepository {
  readonly stored: NewFile[] = [];

  add(file: NewFile): Promise<'added' | 'duplicate'> {
    if (this.stored.some((f) => f.companyId === file.companyId && f.sha256 === file.sha256)) {
      return Promise.resolve('duplicate');
    }
    this.stored.push(file);
    return Promise.resolve('added');
  }

  private summary(f: NewFile): FileSummary {
    return {
      id: f.id,
      companyId: f.companyId,
      kind: f.kind,
      driverId: f.driverId,
      vehicleId: f.vehicleId,
      fileName: f.fileName,
      sizeBytes: f.data.length,
      downloadedOn: f.downloadedOn,
      receivedAt: f.receivedAt,
      source: f.uploadedByDriverId === undefined ? 'office' : 'driver_app',
      card: f.card,
      activity: f.activity,
    };
  }

  private forCompany(companyId: CompanyId): NewFile[] {
    return this.stored
      .filter((f) => f.companyId === companyId)
      .sort(
        (a, b) =>
          b.downloadedOn.localeCompare(a.downloadedOn) ||
          b.receivedAt.getTime() - a.receivedAt.getTime(),
      );
  }

  latestPerSubject(companyId: CompanyId): Promise<FileSummary[]> {
    const seen = new Set<string>();
    const latest: FileSummary[] = [];
    for (const f of this.forCompany(companyId)) {
      const key = `${f.kind}|${f.driverId ?? f.vehicleId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      latest.push(this.summary(f));
    }
    return Promise.resolve(latest);
  }

  recent(companyId: CompanyId, limit: number): Promise<FileSummary[]> {
    return Promise.resolve(
      this.forCompany(companyId)
        .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
        .slice(0, limit)
        .map((f) => this.summary(f)),
    );
  }

  forSubject(
    companyId: CompanyId,
    kind: FileKind,
    subjectId: string,
    limit: number,
  ): Promise<FileSummary[]> {
    return Promise.resolve(
      this.forCompany(companyId)
        .filter((f) => f.kind === kind && (f.driverId ?? f.vehicleId) === subjectId)
        .slice(0, limit)
        .map((f) => this.summary(f)),
    );
  }

  cardFilesFor(
    companyId: CompanyId,
    driverId: DriverId,
    from: string,
    to: string,
    limit: number,
  ): Promise<StoredFile[]> {
    return Promise.resolve(
      this.forCompany(companyId)
        .filter(
          (f) =>
            f.kind === 'driver_card' &&
            f.driverId === driverId &&
            (f.activity === undefined || (f.activity.from <= to && f.activity.to >= from)),
        )
        .slice(0, limit)
        .map((f) => ({ summary: this.summary(f), data: f.data, sha256: f.sha256 })),
    );
  }

  find(companyId: CompanyId, fileId: string): Promise<StoredFile | null> {
    const f = this.stored.find((s) => s.companyId === companyId && s.id === fileId);
    return Promise.resolve(
      f === undefined ? null : { summary: this.summary(f), data: f.data, sha256: f.sha256 },
    );
  }

  remove(companyId: CompanyId, fileId: string): Promise<boolean> {
    const index = this.stored.findIndex((s) => s.companyId === companyId && s.id === fileId);
    if (index < 0) return Promise.resolve(false);
    this.stored.splice(index, 1);
    return Promise.resolve(true);
  }

  latestCardDay(companyId: CompanyId, driverId: DriverId): Promise<string | undefined> {
    return Promise.resolve(
      this.forCompany(companyId).find((f) => f.kind === 'driver_card' && f.driverId === driverId)
        ?.downloadedOn,
    );
  }

  deleteExpired(_now: Date): Promise<number> {
    return Promise.resolve(0);
  }
}

export class InMemoryDriverCompanies implements DriverCompanies {
  readonly byDriver = new Map<string, { id: CompanyId; name: string }[]>();

  activeCompanies(driverId: DriverId): Promise<readonly { id: CompanyId; name: string }[]> {
    return Promise.resolve(this.byDriver.get(driverId) ?? []);
  }
}

export class InMemoryRoster implements CompanyRoster {
  /** `company|driver` and `company|vehicle` pairs. */
  readonly drivers = new Set<string>();
  readonly vehicles = new Set<string>();

  isActiveDriver(companyId: CompanyId, driverId: string): Promise<boolean> {
    return Promise.resolve(this.drivers.has(`${companyId}|${driverId}`));
  }

  hasVehicle(companyId: CompanyId, vehicleId: string): Promise<boolean> {
    return Promise.resolve(this.vehicles.has(`${companyId}|${vehicleId}`));
  }
}

const keyOf = (c: ReminderClaim): string =>
  [c.companyId, c.kind, c.subjectId, c.downloadedOn, c.stage].join('|');

export class InMemoryReminderLog implements ReminderLog {
  readonly claims = new Set<string>();

  claim(claim: ReminderClaim, _at: Date): Promise<boolean> {
    const key = keyOf(claim);
    if (this.claims.has(key)) return Promise.resolve(false);
    this.claims.add(key);
    return Promise.resolve(true);
  }

  release(claims: readonly ReminderClaim[]): Promise<void> {
    for (const c of claims) this.claims.delete(keyOf(c));
    return Promise.resolve();
  }

  deleteOlderThan(_before: Date): Promise<number> {
    return Promise.resolve(0);
  }
}

export class FakeReminderDirectory implements ReminderDirectory {
  driverName(driverId: string): Promise<string> {
    return Promise.resolve('Driver ' + driverId);
  }

  vehicleName(_companyId: CompanyId, vehicleId: string): Promise<string> {
    return Promise.resolve('Vehicle ' + vehicleId);
  }
}

export class FakePusher implements DriverPusher {
  readonly sent: { driverId: string; title: string; body: string }[] = [];
  /** Phones registered, by driver; a driver not listed has none. */
  readonly devices = new Map<string, number>();
  fail = false;

  push(driverId: string, message: { title: string; body: string }) {
    if (this.fail) return Promise.reject(new Error('push down'));
    const devices = this.devices.get(driverId) ?? 0;
    if (devices > 0) this.sent.push({ driverId, ...message });
    return Promise.resolve({ devices, accepted: devices });
  }
}

export class FakeMailer implements Mailer {
  readonly sent: { to: string; subject: string; text: string }[] = [];
  fail = false;

  send(to: string, subject: string, text: string): Promise<void> {
    if (this.fail) return Promise.reject(new Error('mail down'));
    this.sent.push({ to, subject, text });
    return Promise.resolve();
  }
}
