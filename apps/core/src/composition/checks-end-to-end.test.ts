import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import Fastify, { type FastifyInstance } from 'fastify';
import { fileURLToPath } from 'node:url';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createChecksModule, type StaffCaller } from '../modules/checks/api.js';
import { createFleetModule } from '../modules/fleet/api.js';
import { createJobsModule, type Caller } from '../modules/jobs/api.js';
import { runMigrations } from '../platform/migrations/run-migrations.js';
import { attachPoolErrorHandler } from '../platform/db.js';
import { PostgresDataScopes } from '../platform/postgres-data-scopes.js';
import { makeId } from '../shared/brand.js';
import { err, ok } from '../shared/result.js';
import { FakeClock } from '../shared/testing/fake-clock.js';
import { SequentialIdGenerator } from '../shared/testing/sequential-id-generator.js';

const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));

const ACME = '11111111-1111-4111-8111-111111111111';
const BETA = '22222222-2222-4222-8222-222222222222';
const PAT = 'dddddddd-0000-4000-8000-000000000001'; // an active driver of ACME, on a job
const SAM = 'dddddddd-0000-4000-8000-000000000002'; // an active driver of ACME, no job
const OUTSIDER = 'dddddddd-0000-4000-8000-000000000003'; // drives for BETA
const ALEX = 'dddddddd-0000-4000-8000-000000000004'; // an active driver of ACME, no job, who is given a vehicle below
const LORRY = 'eeeeeeee-0000-4000-8000-000000000001';
const LORRY2 = 'eeeeeeee-0000-4000-8000-000000000002';
const BETA_VAN = 'eeeeeeee-0000-4000-8000-0000000000b1';
const BETA_VAN2 = 'eeeeeeee-0000-4000-8000-0000000000b2';
const BETA_LIST = 'aaaaaaaa-0000-4000-8000-0000000000b1';
const CHECK = 'cccccccc-0000-4000-8000-000000000001';
const LIST = 'aaaaaaaa-0000-4000-8000-000000000001';
const OFFICE = '50000000-0000-4000-8000-000000000001'; // a dispatcher at ACME (staff ids are UUIDs)
const BUILDER = '50000000-0000-4000-8000-000000000002'; // a fleet manager at ACME

const dispatchers: Record<string, Caller> = {
  dispatcher: { kind: 'fleet', companyId: ACME as never, privileges: ['dispatch'] },
};
const builders: Record<string, StaffCaller> = {
  [BUILDER]: { kind: 'fleet', companyId: ACME as never, privileges: ['manage_fleet'] },
  [OFFICE]: { kind: 'fleet', companyId: ACME as never, privileges: ['dispatch'] },
  nobody: { kind: 'fleet', companyId: ACME as never, privileges: ['view_live_map'] },
  rival: { kind: 'fleet', companyId: BETA as never, privileges: ['manage_fleet', 'dispatch'] },
};

const stops = [
  { kind: 'pickup', name: 'Depot', location: { lat: 54.97, lon: -2.1 } },
  { kind: 'delivery', name: 'Port', location: { lat: 54.97, lon: -1.6 } },
];

const list = {
  id: LIST,
  name: 'Tractor unit',
  appliesTo: 'all',
  vehicleIds: [],
  items: [
    {
      id: 'tyres',
      kind: 'pass_fail',
      label: 'Tyres',
      required: true,
      severity: 'do_not_drive',
      photoOnDefect: true,
    },
    { id: 'notes', kind: 'note', label: 'Anything else?', required: false },
  ],
};

/**
 * Walk-round checks the way production runs them: the real `checks`, `jobs` and `fleet` modules, as `wagonwise_app`,
 * inside real `DataScopes` transactions with Row-Level Security on. The part fakes cannot prove is that a driver,
 * with only a driver scope, can find the vehicle on their job, read the company's lists, file a check and a
 * photo, and see that it is done, while another company's driver cannot.
 */
describe('walk-round checks end to end (real RLS, real scopes)', () => {
  let container: StartedPostgreSqlContainer;
  let ownerPool: Pool;
  let appPool: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgis/postgis:16-3.4').start();
    ownerPool = new Pool({ connectionString: container.getConnectionUri() });
    attachPoolErrorHandler(ownerPool, () => undefined);
    await runMigrations(ownerPool, migrationsDir);
    await ownerPool.query(`alter role wagonwise_app with login password 'app-password'`);
    await ownerPool.query(`
      insert into fleet.vehicles (id, company_id, name, height_m, width_m, length_m, gross_weight_t)
        values ('${LORRY}', '${ACME}', 'Big Wagon', 4, 2.5, 16, 44),
               ('${LORRY2}', '${ACME}', 'Little Wagon', 4, 2.5, 12, 18);
      insert into fleet.driver_links (id, company_id, driver_id, status, created_at, decided_at)
        values ('f1000000-0000-4000-8000-000000000001', '${ACME}', '${PAT}', 'active', now(), now()),
               ('f1000000-0000-4000-8000-000000000002', '${ACME}', '${SAM}', 'active', now(), now()),
               ('f1000000-0000-4000-8000-000000000003', '${BETA}', '${OUTSIDER}', 'active', now(), now()),
               ('f1000000-0000-4000-8000-000000000004', '${ACME}', '${ALEX}', 'active', now(), now());
    `);

    const url = new URL(container.getConnectionUri());
    url.username = 'wagonwise_app';
    url.password = 'app-password';
    appPool = new Pool({ connectionString: url.toString(), max: 1 });
    attachPoolErrorHandler(appPool, () => undefined);
    const scopes = new PostgresDataScopes(appPool);
    const db = new Kysely<Record<string, unknown>>({
      dialect: new PostgresDialect({ pool: scopes.pool }),
    });
    const clock = new FakeClock('2026-10-09T09:00:00.000Z');
    const ids = new SequentialIdGenerator();
    const identifiers: Record<string, string> = {
      [PAT]: 'pat@example.com',
      [SAM]: 'sam@example.com',
      [OUTSIDER]: 'out@example.com',
      [ALEX]: 'alex@example.com',
    };
    const driverIdentities = {
      getIdentifier: (id: string) => Promise.resolve(identifiers[id] ?? null),
      getName: () => Promise.resolve(null),
    };

    const fleet = createFleetModule({
      db,
      ids,
      clock,
      dataScopes: scopes,
      callers: { getCaller: () => Promise.resolve(null) },
      driverIdentities,
      companyNames: { namesFor: () => Promise.resolve(new Map()) },
      vehicleCapacity: { capacityFor: () => Promise.resolve(99) },
    });
    const jobs = createJobsModule({
      db,
      ids,
      clock,
      dataScopes: scopes,
      callers: { getCaller: (staffId) => Promise.resolve(dispatchers[staffId] ?? null) },
      drivers: { belongsToCompany: (id, company) => fleet.isActiveDriverOfCompany(id, company) },
      vehicles: {
        belongsToCompany: (id, company) =>
          Promise.resolve((id === LORRY || id === LORRY2) && company === ACME),
      },
      vehicleNames: { getName: () => Promise.resolve(null) },
      routes: {
        estimate: () =>
          Promise.resolve(ok({ distanceKm: 40, durationMin: 50, geometry: 'a-line' })),
      },
      navigationProfiles: { provision: () => Promise.resolve(err({ tag: 'VehicleUnavailable' })) },
      driverIdentities,
      // A driver accepting a job asks the checks rules, wired as compose-core.ts does it.
      startGate: { check: (companyId, vehicleId) => checks.jobStartVerdict(companyId, vehicleId) },
    });
    // Wired exactly as compose-core.ts does it.
    const checks = createChecksModule({
      db,
      ids,
      clock,
      dataScopes: scopes,
      callers: { getCaller: (staffId) => Promise.resolve(builders[staffId] ?? null) },
      vehicles: {
        belongsToCompany: async (vehicleId, companyId) =>
          (await fleet.getVehicleCompanyId(vehicleId)) === companyId,
        find: async (vehicleId) => {
          const [companyId, vehicle] = await Promise.all([
            fleet.getVehicleCompanyId(vehicleId),
            fleet.getVehicle(vehicleId),
          ]);
          return companyId === null || vehicle === null
            ? null
            : { companyId: makeId<'CompanyId'>(companyId), name: vehicle.name };
        },
      },
      driverVehicle: {
        companyVehicles: async (driverId) => {
          const identifier = await driverIdentities.getIdentifier(driverId);
          if (identifier === null) return [];
          const companies = await fleet.activeCompaniesOfDriver(driverId, identifier);
          const lists = await Promise.all(
            companies.map(async (c) =>
              (await fleet.listCompanyVehicles(c.id)).map((v) => ({
                id: makeId<'FleetVehicleId'>(v.id),
                companyId: makeId<'CompanyId'>(c.id),
                name: v.name,
              })),
            ),
          );
          return lists.flat();
        },
        currentVehicle: async (driverId) => {
          const vehicleId = await jobs.activeVehicleFor(driverId);
          if (vehicleId === null) return null;
          const [companyId, vehicle] = await Promise.all([
            fleet.getVehicleCompanyId(vehicleId),
            fleet.getVehicle(vehicleId),
          ]);
          return companyId === null || vehicle === null
            ? null
            : {
                id: makeId<'FleetVehicleId'>(vehicleId),
                companyId: makeId<'CompanyId'>(companyId),
                name: vehicle.name,
              };
        },
      },
      membership: {
        isActiveDriverOfCompany: (driverId, companyId) =>
          fleet.isActiveDriverOfCompany(driverId, companyId),
      },
      driverIdentities,
    });

    app = Fastify();
    app.addHook('onRequest', (request, _reply, done) => {
      const staffId = request.headers['x-test-staff-id'];
      if (typeof staffId === 'string') request.staffId = staffId;
      const driverId = request.headers['x-test-driver-id'];
      if (typeof driverId === 'string') request.driverId = driverId;
      done();
    });
    jobs.registerRoutes(app);
    checks.registerRoutes(app);
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await appPool.end();
    await ownerPool.end();
    await container.stop();
  });

  const asStaff = (id: string) => ({ headers: { 'x-test-staff-id': id } });
  const asDriver = (id: string) => ({ headers: { 'x-test-driver-id': id } });
  const submit = (driver: string, answers: unknown[], id = CHECK, vehicleId = LORRY) =>
    app.inject({
      method: 'POST',
      url: '/checks',
      payload: { id, templateId: LIST, vehicleId, answers },
      ...asDriver(driver),
    });

  it('sets up: a company builds a list, and dispatch puts Pat on a job with the lorry', async () => {
    const built = await app.inject({
      method: 'POST',
      url: `/staff/checks/companies/${ACME}/templates`,
      payload: list,
      ...asStaff(BUILDER),
    });
    expect(built.statusCode).toBe(201);

    const created = await app.inject({
      method: 'POST',
      url: `/staff/jobs/companies/${ACME}/jobs`,
      payload: { companyId: ACME, reference: 'CHK-1', stops },
      ...asStaff('dispatcher'),
    });
    const { id } = created.json<{ id: string }>();
    const assigned = await app.inject({
      method: 'POST',
      url: `/staff/jobs/${id}/assign`,
      payload: { driverId: PAT, vehicleId: LORRY },
      ...asStaff('dispatcher'),
    });
    expect(assigned.statusCode).toBe(200);
  });

  it('shows Pat the lists for the lorry on their job, not done yet; a driver with no job and no vehicle given to them has none', async () => {
    const mine = await app.inject({ method: 'GET', url: '/checks/mine', ...asDriver(PAT) });
    expect(mine.statusCode).toBe(200);
    const body = mine.json<{
      vehicle: { id: string; name: string } | null;
      lists: { template: { name: string }; doneToday: boolean }[];
    }>();
    expect(body.vehicle).toEqual({ id: LORRY, name: 'Big Wagon' });
    expect(body.lists.map((l) => [l.template.name, l.doneToday])).toEqual([
      ['Tractor unit', false],
    ]);

    const none = await app.inject({ method: 'GET', url: '/checks/mine', ...asDriver(SAM) });
    // Sam has no job and the firm has not given Sam a vehicle, so there is no vehicle to check and none is offered (migration 0114).
    expect(none.json()).toEqual({ vehicle: null, lists: [], choices: [] });
  });

  it('files Pat’s check with a defect, then a photo for it, and a retry changes nothing', async () => {
    const answers = [{ itemId: 'tyres', value: 'defect', note: 'Nearside front is bald' }];
    const filed = await submit(PAT, answers);
    expect(filed.statusCode).toBe(201);
    expect(filed.json()).toMatchObject({
      result: 'do_not_drive',
      defects: [{ itemId: 'tyres', severity: 'do_not_drive' }],
    });

    const photo = await app.inject({
      method: 'PUT',
      url: `/checks/${CHECK}/photos/tyres`,
      payload: { contentType: 'image/jpeg', dataBase64: Buffer.from('a photo').toString('base64') },
      ...asDriver(PAT),
    });
    expect(photo.statusCode).toBe(204);

    const retry = await submit(PAT, answers);
    expect(retry.statusCode).toBe(201);

    const { rows: defects } = await ownerPool.query(
      'select item_id, status, note, vehicle_name from checks.defects where check_id = $1',
      [CHECK],
    );
    expect(defects).toEqual([
      {
        item_id: 'tyres',
        status: 'open',
        note: 'Nearside front is bald',
        vehicle_name: 'Big Wagon',
      },
    ]);
    const { rows: photos } = await ownerPool.query(
      "select convert_from(data, 'utf8') as text from checks.check_photos where check_id = $1",
      [CHECK],
    );
    expect(photos).toEqual([{ text: 'a photo' }]);
  });

  it('then shows the list as done today, to Pat', async () => {
    const mine = await app.inject({ method: 'GET', url: '/checks/mine', ...asDriver(PAT) });
    expect(mine.json<{ lists: { doneToday: boolean }[] }>().lists[0]?.doneToday).toBe(true);
  });

  it('keeps another company’s driver out: no lists, no filing, no photos on Pat’s check', async () => {
    const mine = await app.inject({ method: 'GET', url: '/checks/mine', ...asDriver(OUTSIDER) });
    expect(mine.json()).toEqual({ vehicle: null, lists: [], choices: [] });
    // Asking for ACME's vehicle by id gets nothing either: they cannot see it.
    const asked = await app.inject({
      method: 'GET',
      url: `/checks/mine?vehicleId=${LORRY}`,
      ...asDriver(OUTSIDER),
    });
    expect(asked.json()).toEqual({ vehicle: null, lists: [], choices: [] });

    const filed = await submit(
      OUTSIDER,
      [{ itemId: 'tyres', value: 'ok' }],
      'cccccccc-0000-4000-8000-000000000002',
    );
    // Their company's database view cannot even see the list, so it is simply not found: nothing leaks.
    expect(filed.statusCode).toBe(404);

    const photo = await app.inject({
      method: 'PUT',
      url: `/checks/${CHECK}/photos/tyres`,
      payload: { contentType: 'image/jpeg', dataBase64: Buffer.from('theirs').toString('base64') },
      ...asDriver(OUTSIDER),
    });
    expect(photo.statusCode).toBe(404);
  });

  describe('a driver with no job', () => {
    const mine = (driver: string, query = '') =>
      app.inject({ method: 'GET', url: `/checks/mine${query}`, ...asDriver(driver) }).then((r) =>
        r.json<{
          vehicle: { id: string; name: string } | null;
          choices: { id: string; name: string }[];
          lists: { doneToday: boolean }[];
        }>(),
      );
    const setAny = (on: boolean) =>
      ownerPool.query(
        `insert into checks.settings (company_id, drivers_pick_any_vehicle) values ($1, $2)
         on conflict (company_id) do update set drivers_pick_any_vehicle = excluded.drivers_pick_any_vehicle`,
        [ACME, on],
      );

    it('is offered no vehicle of the firm until the firm says so, and cannot reach one by asking for its id', async () => {
      expect(await mine(SAM)).toEqual({ vehicle: null, lists: [], choices: [] });
      expect(await mine(SAM, `?vehicleId=${LORRY}`)).toEqual({
        vehicle: null,
        lists: [],
        choices: [],
      });
      // Nor can they file on it: the vehicle is not theirs to see.
      const filed = await submit(
        SAM,
        [{ itemId: 'tyres', value: 'ok' }],
        'cccccccc-0000-4000-8000-000000000008',
        LORRY,
      );
      expect(filed.statusCode).toBe(400);
      expect(filed.json()).toMatchObject({ tag: 'VehicleNotInCompany' });
    });

    it('may check any vehicle of a firm that has turned that on, and only while it is on', async () => {
      await setAny(true);
      const offered = await mine(SAM);
      expect(offered.choices.map((c) => c.name)).toEqual(['Big Wagon', 'Little Wagon']);
      expect(offered.vehicle).toBeNull();
      // Pat did this list on the lorry this morning, and it is the vehicle's check, not Pat's.
      expect(await mine(SAM, `?vehicleId=${LORRY}`)).toMatchObject({
        vehicle: { id: LORRY, name: 'Big Wagon' },
        lists: [{ doneToday: true }],
      });
      // A vehicle id that is nobody's is ignored, and an empty one refused.
      expect(
        (await mine(SAM, '?vehicleId=eeeeeeee-0000-4000-8000-0000000000ff')).vehicle,
      ).toBeNull();
      expect(
        (await app.inject({ method: 'GET', url: '/checks/mine?vehicleId=', ...asDriver(SAM) }))
          .statusCode,
      ).toBe(400);
      await setAny(false);
      expect(await mine(SAM)).toEqual({ vehicle: null, lists: [], choices: [] });
    });

    it('checks the regular vehicle the firm gave them, with nothing to choose, and no other', async () => {
      await ownerPool.query(
        `update fleet.driver_links set usual_vehicle_id = $1 where driver_id = $2`,
        [LORRY, ALEX],
      );
      const due = await mine(ALEX);
      expect(due.vehicle).toEqual({ id: LORRY, name: 'Big Wagon' });
      expect(due.choices).toEqual([{ id: LORRY, name: 'Big Wagon' }]);
      expect(due.lists).toEqual([expect.objectContaining({ doneToday: true })]);
      // Asking for the other vehicle changes nothing: it is not theirs to see.
      expect((await mine(ALEX, `?vehicleId=${LORRY2}`)).vehicle).toEqual({
        id: LORRY,
        name: 'Big Wagon',
      });

      // Filing looks the vehicle up under the driver's own scope: it works for theirs and not for the firm's other one.
      const filed = await submit(
        ALEX,
        [{ itemId: 'tyres', value: 'ok' }],
        'cccccccc-0000-4000-8000-000000000009',
        LORRY,
      );
      expect(filed.statusCode).toBe(201);
      expect(filed.json()).toMatchObject({ result: 'clear' });
      const other = await submit(
        ALEX,
        [{ itemId: 'tyres', value: 'ok' }],
        'cccccccc-0000-4000-8000-00000000000a',
        LORRY2,
      );
      expect(other.statusCode).toBe(400);
      expect(other.json()).toMatchObject({ tag: 'VehicleNotInCompany' });
    });

    it('checks a cover vehicle while it lasts, and the regular one again the day after', async () => {
      await ownerPool.query(
        `update fleet.driver_links set cover_vehicle_id = $1,
           cover_until = (now() at time zone 'Europe/London')::date where driver_id = $2`,
        [LORRY2, ALEX],
      );
      // Today is the cover's last day, so it still stands in.
      expect((await mine(ALEX)).vehicle).toEqual({ id: LORRY2, name: 'Little Wagon' });
      expect((await mine(ALEX)).choices).toEqual([{ id: LORRY2, name: 'Little Wagon' }]);
      await ownerPool.query(
        `update fleet.driver_links set cover_until = (now() at time zone 'Europe/London')::date - 1 where driver_id = $1`,
        [ALEX],
      );
      expect((await mine(ALEX)).vehicle).toEqual({ id: LORRY, name: 'Big Wagon' });
      await ownerPool.query(
        `update fleet.driver_links set cover_vehicle_id = null, cover_until = null where driver_id = $1`,
        [ALEX],
      );
    });

    it('takes the firm’s only vehicle without being given it, until the firm has a second', async () => {
      const built = await app.inject({
        method: 'POST',
        url: `/staff/checks/companies/${BETA}/templates`,
        payload: { ...list, id: BETA_LIST },
        ...asStaff('rival'),
      });
      expect(built.statusCode).toBe(201);
      await ownerPool.query(
        `insert into fleet.vehicles (id, company_id, name, height_m, width_m, length_m, gross_weight_t)
         values ($1, $2, 'The Van', 3, 2, 6, 7.5)`,
        [BETA_VAN, BETA],
      );
      expect(await mine(OUTSIDER)).toMatchObject({
        vehicle: { id: BETA_VAN, name: 'The Van' },
        choices: [{ id: BETA_VAN, name: 'The Van' }],
      });
      await ownerPool.query(
        `insert into fleet.vehicles (id, company_id, name, height_m, width_m, length_m, gross_weight_t)
         values ($1, $2, 'The Second Van', 3, 2, 6, 7.5)`,
        [BETA_VAN2, BETA],
      );
      expect(await mine(OUTSIDER)).toEqual({ vehicle: null, lists: [], choices: [] });
      // And one company's only vehicle is never seen from another: ACME's drivers do not get BETA's.
      expect((await mine(SAM)).choices).toEqual([]);
    });
  });

  it('refuses a colleague filing against Pat’s check id, and answers that do not fit the questions', async () => {
    expect((await submit(SAM, [{ itemId: 'tyres', value: 'ok' }])).statusCode).toBe(403);
    const bad = await submit(
      PAT,
      [{ itemId: 'tyres', value: 'fine' }],
      'cccccccc-0000-4000-8000-000000000003',
    );
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ tag: 'InvalidAnswers' });
  });

  it('needs a driver sign-in', async () => {
    expect((await app.inject({ method: 'GET', url: '/checks/mine' })).statusCode).toBe(401);
  });

  describe('the office side', () => {
    it('lists the checks done, with the driver’s sign-in and how many defects', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/staff/checks/companies/${ACME}/results`,
        ...asStaff(OFFICE),
      });
      expect(response.statusCode).toBe(200);
      const { checks } = response.json<{ checks: Record<string, unknown>[] }>();
      // Pat's, and Alex's on the lorry they were given, with no job (filed above).
      expect(checks).toHaveLength(2);
      expect(checks.find((c) => c.driverLabel === 'alex@example.com')).toMatchObject({
        vehicleName: 'Big Wagon',
        result: 'clear',
      });
      expect(checks.find((c) => c.id === CHECK)).toMatchObject({
        id: CHECK,
        templateName: 'Tractor unit',
        vehicleName: 'Big Wagon',
        driverLabel: 'pat@example.com',
        checkDay: '2026-10-09',
        result: 'do_not_drive',
        defectCount: 1,
      });
    });

    it('shows one check in full, with the questions as they were and which have a photo', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/staff/checks/results/${CHECK}`,
        ...asStaff(OFFICE),
      });
      expect(response.statusCode).toBe(200);
      const detail = response.json<{
        templateVersion: number;
        items: { id: string }[];
        answers: { itemId: string; note?: string }[];
        photoItemIds: string[];
        defects: { status: string }[];
      }>();
      expect(detail.templateVersion).toBe(1);
      expect(detail.items.map((i) => i.id)).toEqual(['tyres', 'notes']);
      expect(detail.answers).toEqual([
        { itemId: 'tyres', value: 'defect', note: 'Nearside front is bald' },
      ]);
      expect(detail.photoItemIds).toEqual(['tyres']);
      expect(detail.defects.map((d) => d.status)).toEqual(['open']);
    });

    it('returns the photo exactly as the driver sent it', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/staff/checks/results/${CHECK}/photos/tyres`,
        ...asStaff(OFFICE),
      });
      expect(response.statusCode).toBe(200);
      const photo = response.json<{ contentType: string; dataBase64: string }>();
      expect(photo.contentType).toBe('image/jpeg');
      expect(Buffer.from(photo.dataBase64, 'base64').toString('utf8')).toBe('a photo');
    });

    it('works a defect through acknowledged to fixed, and it leaves the list of those still to do', async () => {
      const list = () =>
        app.inject({
          method: 'GET',
          url: `/staff/checks/companies/${ACME}/defects`,
          ...asStaff(OFFICE),
        });
      const first = (await list()).json<{ defects: { id: string; status: string }[] }>();
      expect(first.defects).toHaveLength(1);
      const id = first.defects[0]?.id as string;

      const seen = await app.inject({
        method: 'PUT',
        url: `/staff/checks/defects/${id}/status`,
        payload: { status: 'acknowledged' },
        ...asStaff(OFFICE),
      });
      expect(seen.statusCode).toBe(200);
      expect(seen.json()).toMatchObject({ status: 'acknowledged' });
      expect(seen.json<{ statusChangedAt?: string }>().statusChangedAt).toBeDefined();
      expect((await list()).json<{ defects: unknown[] }>().defects).toHaveLength(1);

      await app.inject({
        method: 'PUT',
        url: `/staff/checks/defects/${id}/status`,
        payload: { status: 'fixed' },
        ...asStaff(OFFICE),
      });
      expect((await list()).json<{ defects: unknown[] }>().defects).toHaveLength(0);
      const fixed = await app.inject({
        method: 'GET',
        url: `/staff/checks/companies/${ACME}/defects?status=fixed`,
        ...asStaff(OFFICE),
      });
      expect(fixed.json<{ defects: unknown[] }>().defects).toHaveLength(1);

      const { rows } = await ownerPool.query(
        'select status, status_changed_by from checks.defects where id = $1',
        [id],
      );
      expect(rows[0]).toMatchObject({ status: 'fixed' });
    });

    it('keeps another company out, and staff without access', async () => {
      const detail = await app.inject({
        method: 'GET',
        url: `/staff/checks/results/${CHECK}`,
        ...asStaff('rival'),
      });
      expect(detail.statusCode).toBe(404);
      const photo = await app.inject({
        method: 'GET',
        url: `/staff/checks/results/${CHECK}/photos/tyres`,
        ...asStaff('rival'),
      });
      expect(photo.statusCode).toBe(404);
      const list = await app.inject({
        method: 'GET',
        url: `/staff/checks/companies/${ACME}/results`,
        ...asStaff('rival'),
      });
      expect(list.statusCode).toBe(403);
      const defects = await app.inject({
        method: 'GET',
        url: `/staff/checks/companies/${ACME}/defects`,
        ...asStaff('nobody'),
      });
      expect(defects.statusCode).toBe(403);
    });
  });

  describe('the rules about sending a vehicle out', () => {
    let jobId = '';
    const settings = (payload: object) =>
      app.inject({
        method: 'PUT',
        url: `/staff/checks/companies/${ACME}/settings`,
        payload,
        ...asStaff(BUILDER),
      });
    const accept = (driver: string) =>
      app.inject({
        method: 'POST',
        url: `/jobs/${jobId}/status`,
        payload: { status: 'accepted' },
        ...asDriver(driver),
      });

    it('sets up: dispatch puts Sam on a job with the little wagon', async () => {
      const created = await app.inject({
        method: 'POST',
        url: `/staff/jobs/companies/${ACME}/jobs`,
        payload: { companyId: ACME, reference: 'GATE-1', stops },
        ...asStaff('dispatcher'),
      });
      jobId = created.json<{ id: string }>().id;
      const assigned = await app.inject({
        method: 'POST',
        url: `/staff/jobs/${jobId}/assign`,
        payload: { driverId: SAM, vehicleId: LORRY2 },
        ...asStaff('dispatcher'),
      });
      expect(assigned.statusCode).toBe(200);
    });

    it('makes a firm that asks for it do the check before the driver can accept the job', async () => {
      expect(
        (await settings({ requiredBeforeJob: true, blockOnDoNotDrive: false })).statusCode,
      ).toBe(200);
      const held = await accept(SAM);
      expect(held.statusCode).toBe(409);
      expect(held.json()).toMatchObject({ tag: 'CheckRequired' });
    });

    it('holds the vehicle back for a do-not-drive defect, even with the check done', async () => {
      const filed = await submit(
        SAM,
        [{ itemId: 'tyres', value: 'defect', note: 'Split sidewall' }],
        'cccccccc-0000-4000-8000-0000000000a1',
        LORRY2,
      );
      expect(filed.statusCode).toBe(201);

      await settings({ requiredBeforeJob: true, blockOnDoNotDrive: true });
      const held = await accept(SAM);
      expect(held.statusCode).toBe(409);
      expect(held.json()).toMatchObject({ tag: 'VehicleNotFit' });
    });

    it('lets the driver accept once the office has marked the defect fixed', async () => {
      const list = await app.inject({
        method: 'GET',
        url: `/staff/checks/companies/${ACME}/defects`,
        ...asStaff(OFFICE),
      });
      const open = list.json<{ defects: { id: string; vehicleId: string }[] }>().defects;
      expect(open.map((d) => d.vehicleId)).toEqual([LORRY2]);

      // Seen is not fixed: still held back.
      await app.inject({
        method: 'PUT',
        url: `/staff/checks/defects/${open[0]?.id}/status`,
        payload: { status: 'acknowledged' },
        ...asStaff(OFFICE),
      });
      expect((await accept(SAM)).statusCode).toBe(409);

      await app.inject({
        method: 'PUT',
        url: `/staff/checks/defects/${open[0]?.id}/status`,
        payload: { status: 'fixed' },
        ...asStaff(OFFICE),
      });
      const accepted = await accept(SAM);
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json()).toMatchObject({ status: 'accepted' });
    });
  });
});
