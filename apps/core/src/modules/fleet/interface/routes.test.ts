import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { makeId } from '../../../shared/brand.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { RecordingDataScopes } from '../../../shared/testing/recording-data-scopes.js';
import { SequentialIdGenerator } from '../../../shared/testing/sequential-id-generator.js';
import {
  FixedCodeGenerator,
  InMemoryCompanyCodeRepository,
  InMemoryDriverLinkRepository,
} from '../application/testing/in-memory-driver-links.js';
import { InMemoryFleetVehicleRepository } from '../application/testing/in-memory-fleet-vehicle-repository.js';
import { StubCallerDirectory } from '../application/testing/stub-caller-directory.js';
import type { Caller } from '../application/ports/caller-directory.js';
import { requestToJoin as requestLink } from '../domain/driver-link.js';
import type { StaffId } from '../domain/vehicle.js';
import { registerFleetRoutes, type FleetRouteDeps } from './routes.js';

const dimensions = { heightM: 4.2, widthM: 2.6, lengthM: 16.5, grossWeightT: 32 };
const companyA = '11111111-1111-4111-8111-111111111111';
const companyB = '22222222-2222-4222-8222-222222222222';
const STAFF_HEADER = 'x-test-staff-id';
const SAM = 'sam-driver';
const SAM_NAME = 'Sam Carter';
const SAM_IDENTIFIER = 'sam@example.com';

const ADMIN_ID = makeId<'StaffId'>('admin');
const FLEET_USER_ID = makeId<'StaffId'>('fleet-user'); // companyA, manage_fleet
const VIEWER_ID = makeId<'StaffId'>('viewer'); // companyA, no scope
const OUTSIDER_ID = makeId<'StaffId'>('outsider'); // companyB, manage_fleet

function buildApp(): {
  app: FastifyInstance;
  repo: InMemoryFleetVehicleRepository;
  links: InMemoryDriverLinkRepository;
  codes: InMemoryCompanyCodeRepository;
  scopes: RecordingDataScopes;
} {
  const repo = new InMemoryFleetVehicleRepository();
  const links = new InMemoryDriverLinkRepository();
  const codes = new InMemoryCompanyCodeRepository();
  const scopes = new RecordingDataScopes();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const callers = new Map<StaffId, Caller>([
    [ADMIN_ID, { kind: 'platform' }],
    [
      FLEET_USER_ID,
      { kind: 'fleet', companyId: makeId<'CompanyId'>(companyA), privileges: ['manage_fleet'] },
    ],
    [VIEWER_ID, { kind: 'fleet', companyId: makeId<'CompanyId'>(companyA), privileges: [] }],
    [
      OUTSIDER_ID,
      { kind: 'fleet', companyId: makeId<'CompanyId'>(companyB), privileges: ['manage_fleet'] },
    ],
  ]);
  const deps: FleetRouteDeps = {
    createFleetVehicle: { repo, ids, capacity: { capacityFor: () => Promise.resolve(99) } },
    updateFleetVehicle: { repo },
    deleteFleetVehicle: { repo },
    listFleetVehicles: { repo },
    inviteDriver: { links, ids, clock },
    listDriverLinks: { links },
    settleDriverLink: { links, ids, clock },
    setDriverLinkLabel: { links },
    assignDriverVehicle: { links, vehicles: repo, clock },
    companyCode: { codes, generator: new FixedCodeGenerator(['ABCD2345', 'WXYZ6789']), clock },
    driverIdentities: {
      getName: (id) => Promise.resolve(id === SAM ? SAM_NAME : null),
      getIdentifier: (id) => Promise.resolve(id === SAM ? SAM_IDENTIFIER : null),
    },
    callerDirectory: new StubCallerDirectory(callers),
    dataScopes: scopes,
  };
  const app = Fastify();
  app.addHook('onRequest', (request, _reply, done) => {
    const staffId = request.headers[STAFF_HEADER];
    if (typeof staffId === 'string') {
      request.staffId = staffId;
    }
    done();
  });
  registerFleetRoutes(app, deps);
  return { app, repo, links, codes, scopes };
}

function asStaff(staffId: string): { headers: Record<string, string> } {
  return { headers: { [STAFF_HEADER]: staffId } };
}

describe('POST /staff/fleet/companies/:companyId/vehicles', () => {
  it('201s for an admin', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(ADMIN_ID),
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ companyId: companyA, name: 'Big Wagon' });
  });

  it('201s for a fleet user with the manage_fleet privilege in their own company', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.statusCode).toBe(201);
  });

  it('403s a viewer in the same company with no scope', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(403);
  });

  it('403s a fleet user with the scope but a different company', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(OUTSIDER_ID),
    });
    expect(response.statusCode).toBe(403);
  });

  it('401s with no signed-in staff member', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
    });
    expect(response.statusCode).toBe(401);
  });

  it('400s a malformed body', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { nonsense: true },
      ...asStaff(ADMIN_ID),
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('GET /staff/fleet/companies/:companyId/vehicles', () => {
  it('200s for a viewer with no scope, in their own company', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ vehicles: [] });
  });

  it('403s staff from a different company', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      ...asStaff(OUTSIDER_ID),
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('PUT /staff/fleet/vehicles/:id', () => {
  async function createVehicle(app: FastifyInstance): Promise<string> {
    const created = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(ADMIN_ID),
    });
    return created.json<{ id: string }>().id;
  }

  it('200s for a fleet user with the manage_fleet privilege in the vehicle’s own company', async () => {
    const { app } = buildApp();
    const id = await createVehicle(app);

    const response = await app.inject({
      method: 'PUT',
      url: `/staff/fleet/vehicles/${id}`,
      payload: { name: 'Renamed', dimensions },
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: 'Renamed' });
  });

  it("404s staff from a different company, same as an unknown id (P2-M1.8: ids can't be probed)", async () => {
    const { app } = buildApp();
    const id = await createVehicle(app);

    const response = await app.inject({
      method: 'PUT',
      url: `/staff/fleet/vehicles/${id}`,
      payload: { name: 'Renamed', dimensions },
      ...asStaff(OUTSIDER_ID),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ tag: 'FleetVehicleNotFound' });
  });

  it('404s an unknown id', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'PUT',
      url: '/staff/fleet/vehicles/11111111-1111-4111-8111-111111111111',
      payload: { name: 'Renamed', dimensions },
      ...asStaff(ADMIN_ID),
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('DELETE /staff/fleet/vehicles/:id', () => {
  it('204s for an admin, and the vehicle is actually gone', async () => {
    const { app, repo } = buildApp();
    const created = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(ADMIN_ID),
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: 'DELETE',
      url: `/staff/fleet/vehicles/${id}`,
      ...asStaff(ADMIN_ID),
    });
    expect(response.statusCode).toBe(204);
    expect(await repo.findById(makeId<'FleetVehicleId'>(id))).toBeNull();
  });

  it('403s a viewer with no scope', async () => {
    const { app } = buildApp();
    const created = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      payload: { companyId: companyA, name: 'Big Wagon', dimensions },
      ...asStaff(ADMIN_ID),
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: 'DELETE',
      url: `/staff/fleet/vehicles/${id}`,
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('Row-Level Security scope (P2-M1.7)', () => {
  it('runs an admin as platform and a fleet user as their own company', async () => {
    const { app, scopes } = buildApp();
    await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      ...asStaff(ADMIN_ID),
    });
    await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(scopes.used).toEqual([{ kind: 'platform' }, { kind: 'company', companyId: companyA }]);
  });

  it("runs a refused request in the caller's own company scope, never the target's", async () => {
    const { app, scopes } = buildApp();
    const res = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/vehicles`,
      ...asStaff(OUTSIDER_ID),
    });
    expect(res.statusCode).toBe(403);
    expect(scopes.used).toEqual([{ kind: 'company', companyId: companyB }]);
  });
});

describe('driver links (P2-M2.6)', () => {
  async function requestToJoin(links: InMemoryDriverLinkRepository): Promise<string> {
    const link = requestLink(
      makeId<'DriverLinkId'>('33333333-3333-4333-8333-333333333333'),
      makeId<'CompanyId'>(companyA),
      makeId<'DriverId'>(SAM),
      new Date('2026-10-02T00:00:00.000Z'),
    );
    await links.save(link);
    return link.id;
  }

  it('invites by identifier, 403ing a viewer with no manage_fleet', async () => {
    const { app } = buildApp();
    const forbidden = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/driver-links`,
      payload: { identifier: 'new@example.com' },
      ...asStaff(VIEWER_ID),
    });
    expect(forbidden.statusCode).toBe(403);

    const invited = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/driver-links`,
      payload: { identifier: 'new@example.com' },
      ...asStaff(FLEET_USER_ID),
    });
    expect(invited.statusCode).toBe(201);
    expect(invited.json()).toMatchObject({
      status: 'invited',
      invitedIdentifier: 'new@example.com',
    });
  });

  it('lists a company’s links for a viewer with no manage_fleet, with the driver’s identifier', async () => {
    const { app, links } = buildApp();
    await requestToJoin(links);

    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/driver-links`,
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      links: [{ status: 'requested', driverId: SAM, driverIdentifier: SAM_IDENTIFIER }],
    });
  });

  it('403s listing for staff from a different company', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/driver-links`,
      ...asStaff(OUTSIDER_ID),
    });
    expect(response.statusCode).toBe(403);
  });

  it('approves a request, which becomes active', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);

    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/approve`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'active', driverIdentifier: SAM_IDENTIFIER });
  });

  it('shows the name a driver gave themselves', async () => {
    const { app, links } = buildApp();
    await requestToJoin(links);
    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/driver-links`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.json()).toMatchObject({
      links: [{ driverIdentifier: SAM_IDENTIFIER, driverName: SAM_NAME }],
    });
  });

  it('sets, tidies and clears the company label for a driver', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);
    const put = (label: string, staff = FLEET_USER_ID) =>
      app.inject({
        method: 'PUT',
        url: `/staff/fleet/driver-links/${id}/label`,
        payload: { label },
        ...asStaff(staff),
      });

    const set = await put('  Dave   (artic 3) ');
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({ label: 'Dave (artic 3)', driverName: SAM_NAME });

    const cleared = await put('   ');
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).not.toHaveProperty('label');
  });

  it('refuses a label that is too long, and one from staff without manage_fleet or from another company', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);
    const put = (label: string, staff: string) =>
      app.inject({
        method: 'PUT',
        url: `/staff/fleet/driver-links/${id}/label`,
        payload: { label },
        ...asStaff(staff),
      });

    expect((await put('x'.repeat(61), FLEET_USER_ID)).statusCode).toBe(400);
    expect((await put('Dave', VIEWER_ID)).statusCode).toBe(403);
    expect((await put('Dave', OUTSIDER_ID)).statusCode).toBe(404);
  });

  describe('the vehicle a driver takes out when they have no job', () => {
    const LORRY = '44444444-4444-4444-8444-444444444444';
    const SPARE = '55555555-5555-4555-8555-555555555555';
    const THEIRS = '66666666-6666-4666-8666-666666666666';

    async function active() {
      const world = buildApp();
      const id = await requestToJoin(world.links);
      await approve(world, id);
      for (const [vid, company] of [
        [LORRY, companyA],
        [SPARE, companyA],
        [THEIRS, companyB],
      ] as const) {
        await world.repo.save({
          id: makeId<'FleetVehicleId'>(vid),
          companyId: makeId<'CompanyId'>(company),
          name: vid === LORRY ? 'Big Wagon' : vid === SPARE ? 'Spare' : 'Theirs',
          dimensions,
        });
      }
      return { ...world, id };
    }
    async function approve(world: ReturnType<typeof buildApp>, id: string) {
      await world.app.inject({
        method: 'POST',
        url: `/staff/fleet/driver-links/${id}/approve`,
        ...asStaff(FLEET_USER_ID),
      });
    }
    const put = (
      app: ReturnType<typeof buildApp>['app'],
      id: string,
      payload: object,
      staff: string = FLEET_USER_ID,
    ) =>
      app.inject({
        method: 'PUT',
        url: `/staff/fleet/driver-links/${id}/vehicle`,
        payload,
        ...asStaff(staff),
      });

    it('gives a driver a regular vehicle, and a cover with its last day, and clears them', async () => {
      const { app, id } = await active();
      const set = await put(app, id, {
        usualVehicleId: LORRY,
        cover: { vehicleId: SPARE, until: '2026-01-09' },
      });
      expect(set.statusCode).toBe(200);
      expect(set.json()).toMatchObject({
        usualVehicleId: LORRY,
        coverVehicleId: SPARE,
        coverUntil: '2026-01-09',
      });
      const cleared = await put(app, id, { usualVehicleId: null, cover: null });
      expect(cleared.statusCode).toBe(200);
      for (const key of ['usualVehicleId', 'coverVehicleId', 'coverUntil']) {
        expect(cleared.json()).not.toHaveProperty(key);
      }
    });

    it('shows each driver link with its vehicles in the list', async () => {
      const { app, id } = await active();
      await put(app, id, { usualVehicleId: LORRY, cover: null });
      const list = await app.inject({
        method: 'GET',
        url: `/staff/fleet/companies/${companyA}/driver-links`,
        ...asStaff(FLEET_USER_ID),
      });
      expect(list.json()).toMatchObject({ links: [{ usualVehicleId: LORRY }] });
    });

    it('refuses a vehicle of another company, a cover that has ended or runs too long, and a driver who has not joined', async () => {
      const { app, id, links } = await active();
      expect((await put(app, id, { usualVehicleId: THEIRS, cover: null })).statusCode).toBe(404);
      expect(
        (
          await put(app, id, {
            usualVehicleId: null,
            cover: { vehicleId: THEIRS, until: '2026-01-09' },
          })
        ).statusCode,
      ).toBe(404);
      // The test clock starts on 1 January 2026.
      for (const until of ['2025-12-31', '2026-06-01', 'next week', '2026-02-30']) {
        const response = await put(app, id, {
          usualVehicleId: null,
          cover: { vehicleId: SPARE, until },
        });
        expect(response.statusCode, until).toBe(400);
        expect(response.json()).toMatchObject({ tag: 'InvalidCover' });
      }
      const pending = await requestToJoin2(links);
      expect((await put(app, pending, { usualVehicleId: LORRY, cover: null })).statusCode).toBe(
        409,
      );
    });

    it('is for staff with manage_fleet of that company, and no one else', async () => {
      const { app, id } = await active();
      const body = { usualVehicleId: LORRY, cover: null };
      expect((await put(app, id, body, VIEWER_ID)).statusCode).toBe(403);
      expect((await put(app, id, body, OUTSIDER_ID)).statusCode).toBe(404);
      expect((await put(app, id, { nonsense: true })).statusCode).toBe(400);
    });

    async function requestToJoin2(links: InMemoryDriverLinkRepository): Promise<string> {
      const link = requestLink(
        makeId<'DriverLinkId'>('77777777-7777-4777-8777-777777777777'),
        makeId<'CompanyId'>(companyA),
        makeId<'DriverId'>('alex'),
        new Date('2026-10-02T00:00:00.000Z'),
      );
      await links.save(link);
      return link.id;
    }
  });

  it('declines a request, which is turned down rather than removed', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);

    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/decline`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'declined' });
  });

  it('removes an active driver', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);
    await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/approve`,
      ...asStaff(FLEET_USER_ID),
    });

    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/remove`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'left' });
  });

  it("404s approving a link in a company the caller can't see, same as an unknown id", async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);

    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/approve`,
      ...asStaff(OUTSIDER_ID),
    });
    expect(response.statusCode).toBe(404);
  });

  it('403s approving as a viewer with no manage_fleet', async () => {
    const { app, links } = buildApp();
    const id = await requestToJoin(links);

    const response = await app.inject({
      method: 'POST',
      url: `/staff/fleet/driver-links/${id}/approve`,
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('the company code (P2-M2.6)', () => {
  it('makes one the first time it is asked for, and shows the same one after', async () => {
    const { app } = buildApp();
    const first = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/code`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ code: 'ABCD-2345' });

    const second = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/code`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(second.json()).toEqual({ code: 'ABCD-2345' });
  });

  it('regenerates to a new code, which stops the old one existing', async () => {
    const { app, codes } = buildApp();
    await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/code`,
      ...asStaff(FLEET_USER_ID),
    });

    const regenerated = await app.inject({
      method: 'POST',
      url: `/staff/fleet/companies/${companyA}/code/regenerate`,
      ...asStaff(FLEET_USER_ID),
    });
    expect(regenerated.json()).toEqual({ code: 'WXYZ-6789' });
    expect(await codes.findByCompany(makeId<'CompanyId'>(companyA))).toBe('WXYZ6789');
  });

  it('403s a viewer with no manage_fleet', async () => {
    const { app } = buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/staff/fleet/companies/${companyA}/code`,
      ...asStaff(VIEWER_ID),
    });
    expect(response.statusCode).toBe(403);
  });
});
