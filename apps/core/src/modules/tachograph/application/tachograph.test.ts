import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { makeId } from '../../../shared/brand.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { cardFile, type ActivityDay } from '../domain/testing/card-file.js';
import type { StaffCaller } from './ports.js';
import {
  deleteFile,
  downloadFile,
  listFiles,
  listHistory,
  listActivity,
  listMine,
  sendMyFile,
  setDriverRules,
  setFirmSettings,
  uploadFile,
  type TachographDeps,
} from './tachograph.js';
import {
  InMemoryDriverCompanies,
  InMemoryDriverRules,
  InMemoryFiles,
  InMemoryRoster,
  InMemorySettings,
} from './testing/in-memory.js';

const ACME = makeId<'CompanyId'>('acme');
const BETA = makeId<'CompanyId'>('beta');
const SAM = makeId<'DriverId'>('sam');
const STAFF = makeId<'StaffId'>('staff-1');
const manager: StaffCaller = { kind: 'fleet', companyId: ACME, privileges: ['manage_fleet'] };
const dispatcher: StaffCaller = { kind: 'fleet', companyId: ACME, privileges: ['dispatch'] };
const rival: StaffCaller = { kind: 'fleet', companyId: BETA, privileges: ['manage_fleet'] };

const bytes = Buffer.from([0, 1, 2, 3, 250, 251]);
const b64 = bytes.toString('base64');

function build(options: { paused?: boolean } = {}) {
  let n = 0;
  const deps = {
    settings: new InMemorySettings(),
    rules: new InMemoryDriverRules(),
    files: new InMemoryFiles(),
    companies: new InMemoryDriverCompanies(),
    roster: new InMemoryRoster(),
    accounts: { pausedCompanyName: () => Promise.resolve(options.paused === true ? 'Acme' : null) },
    ids: { newId: () => `file-${++n}` },
    clock: new FakeClock('2026-11-26T10:00:00.000Z'),
  } satisfies TachographDeps;
  deps.companies.byDriver.set(SAM, [{ id: ACME, name: 'Acme Haulage' }]);
  deps.roster.drivers.add(`${ACME}|${SAM}`);
  deps.roster.vehicles.add(`${ACME}|veh-1`);
  return deps;
}

const card = {
  kind: 'driver_card',
  driverId: SAM,
  fileName: 'C_sam.DDD',
  downloadedOn: '2026-11-20',
  dataBase64: b64,
} as const;

describe('the office uploads a file', () => {
  it('keeps the bytes exactly as sent, with their SHA-256 and the name, for a driver of the company', async () => {
    const deps = build();
    const r = await uploadFile(deps, manager, STAFF, ACME, card);
    expect(r).toEqual({ ok: true, value: { duplicate: false } });
    const stored = deps.files.stored[0];
    expect(stored?.data.equals(bytes)).toBe(true);
    expect(stored?.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(stored?.fileName).toBe('C_sam.DDD');
    expect(stored?.uploadedByStaffId).toBe(STAFF);
  });

  it('takes a vehicle unit file for one of the company vehicles', async () => {
    const deps = build();
    const r = await uploadFile(deps, manager, STAFF, ACME, {
      kind: 'vehicle_unit',
      vehicleId: 'veh-1',
      fileName: 'V_ab12.ddd',
      downloadedOn: '2026-11-01',
      dataBase64: b64,
    });
    expect(r.ok).toBe(true);
    expect(deps.files.stored[0]?.kind).toBe('vehicle_unit');
  });

  it('refuses a driver who is not one of the company, and a vehicle that is not one of its own', async () => {
    const deps = build();
    expect(
      await uploadFile(deps, manager, STAFF, ACME, { ...card, driverId: 'someone-else' }),
    ).toEqual({
      ok: false,
      error: { tag: 'SubjectNotFound' },
    });
    expect(
      await uploadFile(deps, manager, STAFF, ACME, {
        kind: 'vehicle_unit',
        vehicleId: 'veh-9',
        fileName: 'v.ddd',
        downloadedOn: '2026-11-01',
        dataBase64: b64,
      }),
    ).toEqual({ ok: false, error: { tag: 'SubjectNotFound' } });
    expect(deps.files.stored).toHaveLength(0);
  });

  it('is for whoever manages the fleet of that company, and no one else', async () => {
    const deps = build();
    for (const caller of [dispatcher, rival]) {
      expect(await uploadFile(deps, caller, STAFF, ACME, card)).toEqual({
        ok: false,
        error: { tag: 'Forbidden' },
      });
      expect(await listFiles(deps, caller, ACME)).toEqual({
        ok: false,
        error: { tag: 'Forbidden' },
      });
    }
    expect((await uploadFile(deps, { kind: 'platform' }, STAFF, ACME, card)).ok).toBe(true);
  });

  it('keeps one copy of the same file, and says so', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, card);
    const again = await uploadFile(deps, manager, STAFF, ACME, {
      ...card,
      downloadedOn: '2026-11-25',
    });
    expect(again).toEqual({ ok: true, value: { duplicate: true } });
    expect(deps.files.stored).toHaveLength(1);
    expect(deps.files.stored[0]?.downloadedOn).toBe('2026-11-20');
  });

  it.each([
    ['an empty file', { dataBase64: '' }, 'empty'],
    ['a date in the future', { downloadedOn: '2026-12-25' }, 'bad_date'],
    ['a date that does not exist', { downloadedOn: '2026-02-30' }, 'bad_date'],
    ['a blank name', { fileName: ' / ' }, 'bad_name'],
  ])('refuses %s', async (_what, change, reason) => {
    const deps = build();
    expect(await uploadFile(deps, manager, STAFF, ACME, { ...card, ...change })).toEqual({
      ok: false,
      error: { tag: 'InvalidFile', reason },
    });
  });

  it('refuses a file over the size limit', async () => {
    const deps = build();
    const big = Buffer.alloc(6_000_001, 1).toString('base64');
    expect(await uploadFile(deps, manager, STAFF, ACME, { ...card, dataBase64: big })).toEqual({
      ok: false,
      error: { tag: 'InvalidFile', reason: 'too_big' },
    });
  });

  it('keeps only the name of the file, not folders or control characters', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, {
      ...card,
      fileName: 'C:\\Users\\sam\\Downloads\\sam\u0007.DDD',
    });
    expect(deps.files.stored[0]?.fileName).toBe('sam.DDD');
  });
});

describe('the office reads and removes files', () => {
  it('lists the newest file for each card and unit, and the recent files', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, card);
    await uploadFile(deps, manager, STAFF, ACME, {
      ...card,
      downloadedOn: '2026-11-24',
      dataBase64: Buffer.from('newer').toString('base64'),
    });
    const r = await listFiles(deps, manager, ACME);
    expect(r.ok && r.value.latest.map((f) => f.downloadedOn)).toEqual(['2026-11-24']);
    expect(r.ok && r.value.recent).toHaveLength(2);
  });

  it("lists every file held for one driver, newest download first, and not another driver's or a vehicle's", async () => {
    const deps = build();
    deps.roster.drivers.add(`${ACME}|kim`);
    const at = (day: string, body: string) => ({
      ...card,
      downloadedOn: day,
      dataBase64: Buffer.from(body).toString('base64'),
    });
    await uploadFile(deps, manager, STAFF, ACME, at('2026-10-20', 'a'));
    await uploadFile(deps, manager, STAFF, ACME, at('2026-11-17', 'b'));
    await uploadFile(deps, manager, STAFF, ACME, at('2026-09-22', 'c'));
    await uploadFile(deps, manager, STAFF, ACME, { ...at('2026-11-18', 'd'), driverId: 'kim' });
    await uploadFile(deps, manager, STAFF, ACME, {
      kind: 'vehicle_unit',
      vehicleId: 'veh-1',
      fileName: 'V.ddd',
      downloadedOn: '2026-11-19',
      dataBase64: b64,
    });
    const r = await listHistory(deps, manager, ACME, 'driver_card', SAM);
    expect(r.ok && r.value.map((f) => f.downloadedOn)).toEqual([
      '2026-11-17',
      '2026-10-20',
      '2026-09-22',
    ]);
    const unit = await listHistory(deps, manager, ACME, 'vehicle_unit', 'veh-1');
    expect(unit.ok && unit.value).toHaveLength(1);
    const none = await listHistory(deps, manager, ACME, 'driver_card', 'nobody');
    expect(none).toEqual({ ok: true, value: [] });
  });

  it('keeps the history to whoever manages that company', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, card);
    for (const caller of [dispatcher, rival]) {
      expect(await listHistory(deps, caller, ACME, 'driver_card', SAM)).toEqual({
        ok: false,
        error: { tag: 'Forbidden' },
      });
    }
  });

  it('gives back the file as received, and deletes it', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, card);
    const id = deps.files.stored[0]?.id ?? '';
    const got = await downloadFile(deps, manager, ACME, id);
    expect(got.ok && got.value.data.equals(bytes)).toBe(true);
    expect(await downloadFile(deps, rival, ACME, id)).toEqual({
      ok: false,
      error: { tag: 'Forbidden' },
    });
    expect(await deleteFile(deps, manager, ACME, id)).toEqual({ ok: true, value: undefined });
    expect(await deleteFile(deps, manager, ACME, id)).toEqual({
      ok: false,
      error: { tag: 'FileNotFound' },
    });
  });
});

describe('a driver sends their own card file', () => {
  const send = {
    fileName: 'C_sam.DDD',
    downloadedOn: '2026-11-25',
    dataBase64: b64,
    wordingVersion: 1,
  };

  it("is turned away until the firm has switched it on, then goes to that firm as the driver's own file", async () => {
    const deps = build();
    expect(await sendMyFile(deps, SAM, 'sam@example.com', ACME, send)).toEqual({
      ok: false,
      error: { tag: 'FirmNotEnabled' },
    });
    await setFirmSettings(deps, manager, STAFF, ACME, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    expect(await sendMyFile(deps, SAM, 'sam@example.com', ACME, send)).toEqual({
      ok: true,
      value: { duplicate: false },
    });
    const stored = deps.files.stored[0];
    expect(stored).toMatchObject({
      kind: 'driver_card',
      driverId: SAM,
      uploadedByDriverId: SAM,
      wordingVersion: 1,
    });
  });

  it('only goes to a firm the driver drives for', async () => {
    const deps = build();
    await setFirmSettings(deps, rival, STAFF, BETA, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    expect(await sendMyFile(deps, SAM, 'sam@example.com', BETA, send)).toEqual({
      ok: false,
      error: { tag: 'CompanyNotFound' },
    });
  });

  it('is held back for a paused firm', async () => {
    const deps = build({ paused: true });
    await setFirmSettings(deps, manager, STAFF, ACME, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    expect((await sendMyFile(deps, SAM, 'sam@example.com', ACME, send)).ok).toBe(false);
  });

  it('shows each firm, whether it takes files, and the day of the last file sent', async () => {
    const deps = build();
    await setFirmSettings(deps, manager, STAFF, ACME, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    expect(await listMine(deps, SAM, 'sam@example.com')).toEqual([
      {
        companyId: ACME,
        companyName: 'Acme Haulage',
        firmEnabled: true,
        lastDownloadedOn: undefined,
      },
    ]);
    await sendMyFile(deps, SAM, 'sam@example.com', ACME, send);
    expect((await listMine(deps, SAM, 'sam@example.com'))[0]?.lastDownloadedOn).toBe('2026-11-25');
  });
});

describe('what a driver card file says about its card', () => {
  const file = cardFile({
    cardNumber: 'TEST000000000100',
    surname: 'Smith',
    firstNames: 'Sam',
    expiresAt: '2027-02-28T23:59:59Z',
  });
  const readable = { ...card, dataBase64: file.toString('base64') };

  it('is read when the office uploads a card file, and shown with the file', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, readable);
    const listed = await listFiles(deps, manager, ACME);
    expect(listed.ok && listed.value.latest[0]?.card).toEqual({
      cardNumber: 'TEST000000000100',
      holderName: 'Sam Smith',
      expiresOn: '2027-02-28',
      generations: '1',
    });
    // The bytes are the same as were sent.
    expect(deps.files.stored[0]?.data.equals(file)).toBe(true);
  });

  it('is read when a driver sends their own card file', async () => {
    const deps = build();
    await setFirmSettings(deps, manager, STAFF, ACME, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    await sendMyFile(deps, SAM, 'sam@example.com', ACME, {
      fileName: 'C_sam.DDD',
      downloadedOn: '2026-11-20',
      dataBase64: readable.dataBase64,
    });
    expect(deps.files.stored[0]?.card?.holderName).toBe('Sam Smith');
  });

  it('is nothing for a file that does not read, and the file is kept all the same', async () => {
    const deps = build();
    const r = await uploadFile(deps, manager, STAFF, ACME, card);
    expect(r).toEqual({ ok: true, value: { duplicate: false } });
    expect(deps.files.stored[0]?.card).toBeUndefined();
    expect(deps.files.stored[0]?.activity).toBeUndefined();
  });

  it('is not read from a vehicle unit file', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, {
      kind: 'vehicle_unit',
      vehicleId: 'veh-1',
      fileName: 'V_ab12.ddd',
      downloadedOn: '2026-11-01',
      dataBase64: file.toString('base64'),
    });
    expect(deps.files.stored[0]?.card).toBeUndefined();
  });
});

describe('what a driver card file says about the activity on it', () => {
  const file = cardFile({
    cardNumber: 'TEST000000000100',
    surname: 'Smith',
    firstNames: 'Sam',
    expiresAt: '2027-02-28T23:59:59Z',
    days: [
      { date: '2026-11-02', worked: true },
      { date: '2026-11-03', worked: false },
      { date: '2026-11-04', worked: true },
    ],
  });
  const withActivity = { ...card, dataBase64: file.toString('base64') };

  it('is read when the office uploads a card file, and shown with the file', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, withActivity);
    const listed = await listFiles(deps, manager, ACME);
    expect(listed.ok && listed.value.latest[0]?.activity).toEqual({
      from: '2026-11-02',
      to: '2026-11-04',
      workDays: 2,
    });
  });

  it('is read when a driver sends their own card file', async () => {
    const deps = build();
    await setFirmSettings(deps, manager, STAFF, ACME, {
      driversMaySend: true,
      retentionMonths: 12,
      remindersEnabled: true,
    });
    await sendMyFile(deps, SAM, 'sam@example.com', ACME, {
      fileName: 'C_sam.DDD',
      downloadedOn: '2026-11-20',
      dataBase64: withActivity.dataBase64,
    });
    expect(deps.files.stored[0]?.activity?.workDays).toBe(2);
  });

  it('is nothing for a card file with no activity on it, which still has its card', async () => {
    const deps = build();
    const bare = cardFile({
      cardNumber: 'TEST000000000100',
      surname: 'Smith',
      firstNames: 'Sam',
      expiresAt: '2027-02-28T23:59:59Z',
    });
    await uploadFile(deps, manager, STAFF, ACME, { ...card, dataBase64: bare.toString('base64') });
    expect(deps.files.stored[0]?.activity).toBeUndefined();
    expect(deps.files.stored[0]?.card?.holderName).toBe('Sam Smith');
  });

  it('is not read from a vehicle unit file', async () => {
    const deps = build();
    await uploadFile(deps, manager, STAFF, ACME, {
      kind: 'vehicle_unit',
      vehicleId: 'veh-1',
      fileName: 'V_ab12.ddd',
      downloadedOn: '2026-11-01',
      dataBase64: file.toString('base64'),
    });
    expect(deps.files.stored[0]?.activity).toBeUndefined();
  });
});

describe("a driver's days, read from the card files held", () => {
  const worked = (date: string): ActivityDay => ({ date, worked: true });
  const off = (date: string): ActivityDay => ({ date, worked: false });
  const send = (
    deps: ReturnType<typeof build>,
    downloadedOn: string,
    days: ActivityDay[],
    over: { driverId?: string; cardNumber?: string } = {},
  ) =>
    uploadFile(deps, manager, STAFF, ACME, {
      ...card,
      driverId: over.driverId ?? SAM,
      downloadedOn,
      fileName: `C_${downloadedOn}.DDD`,
      dataBase64: cardFile({
        cardNumber: over.cardNumber ?? '1000000000001234',
        surname: 'Smith',
        firstNames: 'Sam',
        expiresAt: '2030-01-01T00:00:00Z',
        days,
      }).toString('base64'),
    });

  it('gives each day in the window, oldest first, as stretches of time with the card number', async () => {
    const deps = build();
    await send(deps, '2026-11-06', [off('2026-11-01'), worked('2026-11-02'), worked('2026-11-03')]);
    const r = await listActivity(deps, manager, ACME, SAM, '2026-11-01', '2026-11-30');
    expect(r.ok && r.value.days.map((d) => d.date)).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
    ]);
    const day = r.ok ? r.value.days[1] : undefined;
    expect(day?.cardNumber).toBe('1000000000001234');
    expect(day?.segments).toEqual([
      { from: 60, to: 330, state: 'drive', manual: false, exceeds: [] },
      { from: 330, to: 600, state: 'drive', manual: false, exceeds: ['continuous_driving'] },
      { from: 600, to: 1440, state: 'rest', manual: false, exceeds: [] },
    ]);
    expect(r.ok && r.value.days[0]?.segments).toEqual([
      { from: 0, to: 1440, state: 'rest', manual: true, exceeds: [] },
    ]);
  });

  it('leaves the time after the last change of a file unknown, so driving that may have stopped is not run on to midnight', async () => {
    const deps = build();
    // The newest day of the file is a worked day: drive from 01:00 to 10:00, then rest from 10:00. Nothing says how long the rest lasted.
    await send(deps, '2026-11-02', [worked('2026-11-02')]);
    const r = await listActivity(deps, manager, ACME, SAM, '2026-11-02', '2026-11-02');
    expect(r.ok && r.value.days[0]?.segments?.at(-1)).toMatchObject({ from: 330, state: 'drive' });
    expect(r.ok && r.value.days[0]?.segments?.map((s) => s.to).at(-1)).toBe(600);
    // The same day in an older file with a newer one after it keeps its rest to midnight.
    const both = build();
    await send(both, '2026-11-02', [worked('2026-11-02')]);
    await send(both, '2026-11-05', [worked('2026-11-02'), worked('2026-11-03')]);
    const later = await listActivity(both, manager, ACME, SAM, '2026-11-02', '2026-11-02');
    expect(later.ok && later.value.days[0]?.segments?.at(-1)).toMatchObject({
      state: 'rest',
      to: 1440,
    });
  });

  it('reports a weekly rest that did not start in time, read from rest before the window, only when its date is in the window', async () => {
    const deps = build();
    // A day of rest, then eight days of work with 15 hour rests, then two days of rest: the first weekly rest ended on the 2nd, and the
    // next began on the 9th, past the six days that ended on the 8th.
    await send(deps, '2026-11-11', [
      off('2026-11-01'),
      ...['02', '03', '04', '05', '06', '07', '08', '09'].map((d) => worked(`2026-11-${d}`)),
      off('2026-11-10'),
      off('2026-11-11'),
    ]);
    const inWindow = await listActivity(deps, manager, ACME, SAM, '2026-11-08', '2026-11-11');
    expect(
      inWindow.ok && inWindow.value.findings.filter((f) => f.kind === 'weekly_rest'),
    ).toMatchObject([{ kind: 'weekly_rest', date: '2026-11-08', minute: 60, limitMinutes: 8640 }]);
    const after = await listActivity(deps, manager, ACME, SAM, '2026-11-10', '2026-11-11');
    expect(after.ok && after.value.findings.filter((f) => f.kind === 'weekly_rest')).toEqual([]);
  });

  it('keeps to the window, and takes an overlapping day from the file downloaded last', async () => {
    const deps = build();
    await send(deps, '2026-11-03', [off('2026-11-01'), off('2026-11-02'), off('2026-11-03')]);
    await send(deps, '2026-11-10', [
      worked('2026-11-03'),
      worked('2026-11-04'),
      worked('2026-11-05'),
    ]);
    const r = await listActivity(deps, manager, ACME, SAM, '2026-11-02', '2026-11-04');
    expect(r.ok && r.value.days.map((d) => d.date)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
    ]);
    const files = deps.files.stored.map((f) => f.id);
    expect(r.ok && r.value.days.map((d) => d.fileId)).toEqual([files[0], files[1], files[1]]);
    expect(r.ok && r.value.days[1]?.segments?.[0]?.state).toBe('drive');
  });

  it("does not mix in another driver's files, and has nothing for a driver with none", async () => {
    const deps = build();
    deps.roster.drivers.add(`${ACME}|kim`);
    await send(deps, '2026-11-06', [worked('2026-11-02')], { driverId: 'kim' });
    expect(await listActivity(deps, manager, ACME, SAM, '2026-11-01', '2026-11-30')).toEqual({
      ok: true,
      value: { ruleSet: 'assimilated', days: [], findings: [], weeks: [] },
    });
  });

  it('reads a file kept before its dates were read, and gives nothing for a file that is not a card', async () => {
    const deps = build();
    await send(deps, '2026-11-06', [worked('2026-11-02')]);
    const stored = deps.files.stored[0];
    if (stored !== undefined) deps.files.stored[0] = { ...stored, activity: undefined };
    await uploadFile(deps, manager, STAFF, ACME, card); // bytes that are not a card file
    const r = await listActivity(deps, manager, ACME, SAM, '2026-11-01', '2026-11-30');
    expect(r.ok && r.value.days.map((d) => d.date)).toEqual(['2026-11-02']);
  });

  it('lists the driving that went past a limit, for the days asked about only, and reads the days before for it', async () => {
    const deps = build();
    // 9 hours of driving from 01:00 with no break on each of the 2nd and 3rd, and a day off between.
    await send(deps, '2026-11-06', [worked('2026-11-02'), off('2026-11-03'), worked('2026-11-04')]);
    const all = await listActivity(deps, manager, ACME, SAM, '2026-11-02', '2026-11-30');
    expect(all.ok && all.value.findings).toEqual([
      {
        kind: 'continuous_driving',
        date: '2026-11-02',
        minute: 330,
        minutes: 540,
        limitMinutes: 270,
      },
      {
        kind: 'continuous_driving',
        date: '2026-11-04',
        minute: 330,
        minutes: 540,
        limitMinutes: 270,
      },
    ]);
    expect(all.ok && all.value.weeks).toEqual([
      { weekStart: '2026-11-02', drivingMinutes: 1080, daysWithRecords: 3 },
    ]);
    // Asked about the 4th only: its own finding, and the week it is in; not the 2nd's.
    const later = await listActivity(deps, manager, ACME, SAM, '2026-11-04', '2026-11-04');
    expect(later.ok && later.value.findings.map((f) => f.date)).toEqual(['2026-11-04']);
    expect(later.ok && later.value.days.map((d) => d.date)).toEqual(['2026-11-04']);
    expect(later.ok && later.value.weeks).toHaveLength(1);
    // Asked about the 5th on: no finding, and no week without a day of it.
    const after = await listActivity(deps, manager, ACME, SAM, '2026-11-09', '2026-11-12');
    expect(after).toEqual({
      ok: true,
      value: { ruleSet: 'assimilated', days: [], findings: [], weeks: [] },
    });
  });

  describe('which rules the driver is checked against', () => {
    const findingKinds = async (deps: ReturnType<typeof build>) => {
      const r = await listActivity(deps, manager, ACME, SAM, '2026-11-01', '2026-11-30');
      return r.ok ? r.value : undefined;
    };

    it('is the assimilated EU rules until a manager sets another, which changes the checks run on the same file', async () => {
      const deps = build();
      // A 9 hour day of driving with no break: past 4 hours 30 under the EU rules, and nothing at all under the GB domestic rules.
      await send(deps, '2026-11-06', [off('2026-11-01'), worked('2026-11-02')]);
      const before = await findingKinds(deps);
      expect(before?.ruleSet).toBe('assimilated');
      expect(before?.findings.map((f) => f.kind)).toContain('continuous_driving');

      expect(await setDriverRules(deps, manager, STAFF, ACME, SAM, 'gb_domestic')).toEqual({
        ok: true,
        value: 'gb_domestic',
      });
      const after = await findingKinds(deps);
      expect(after?.ruleSet).toBe('gb_domestic');
      expect(after?.findings).toEqual([]);
      // The test card file leaves the first hour of a worked day unknown, so the start of its working day is not known: nothing was checked, which "findings: []" alone would not say.
      expect(after?.workingDays).toEqual({ judged: 0, exempt: 0, notJudged: 1 });
      expect(before?.workingDays).toBeUndefined();
      expect(after?.days[1]?.segments?.every((seg) => seg.exceeds.length === 0)).toBe(true);

      // And back again.
      await setDriverRules(deps, manager, STAFF, ACME, SAM, 'assimilated');
      expect((await findingKinds(deps))?.findings.map((f) => f.kind)).toContain(
        'continuous_driving',
      );
    });

    it('is for one driver of one company, and for whoever manages it', async () => {
      const deps = build();
      deps.roster.drivers.add(`${ACME}|alex`);
      await setDriverRules(deps, manager, STAFF, ACME, SAM, 'gb_domestic_light_goods');
      expect(await deps.rules.get(ACME, SAM)).toBe('gb_domestic_light_goods');
      expect(await deps.rules.get(ACME, makeId<'DriverId'>('alex'))).toBe('assimilated');
      expect(await deps.rules.get(BETA, SAM)).toBe('assimilated');

      for (const caller of [dispatcher, rival]) {
        expect(await setDriverRules(deps, caller, STAFF, ACME, SAM, 'gb_domestic')).toEqual({
          ok: false,
          error: { tag: 'Forbidden' },
        });
      }
      expect(await deps.rules.get(ACME, SAM)).toBe('gb_domestic_light_goods');
    });

    it('is refused for someone who is not a driver of the company', async () => {
      const deps = build();
      expect(
        await setDriverRules(
          deps,
          manager,
          STAFF,
          ACME,
          makeId<'DriverId'>('stranger'),
          'gb_domestic',
        ),
      ).toEqual({ ok: false, error: { tag: 'SubjectNotFound' } });
    });
  });

  it('is for whoever manages that company, and no one else', async () => {
    const deps = build();
    await send(deps, '2026-11-06', [worked('2026-11-02')]);
    for (const caller of [dispatcher, rival]) {
      expect(await listActivity(deps, caller, ACME, SAM, '2026-11-01', '2026-11-30')).toEqual({
        ok: false,
        error: { tag: 'Forbidden' },
      });
    }
  });
});
