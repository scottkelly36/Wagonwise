import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerDashboardRoutes } from './dashboard-routes.js';
import { FakeCoreClient, FakeStaffTokenVerifier } from './testing/fakes.js';

const STAFF_TOKEN = 'a-staff-token';
const AUTH = { authorization: `Bearer ${STAFF_TOKEN}` };
const ACME = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const DIMENSIONS = { heightM: 4, widthM: 2.5, lengthM: 16, grossWeightT: 44 };
const VEHICLE = { name: 'Unit 1', dimensions: DIMENSIONS };
const PICKUP = { kind: 'pickup', name: 'Depot', location: { lat: 54.97, lon: -2.1 } };
const DELIVERY = { kind: 'delivery', name: 'Site', location: { lat: 55.0, lon: -1.9 } };
const JOB = { companyId: ACME, reference: 'J-1', stops: [PICKUP, DELIVERY] };

function buildApp(): { app: FastifyInstance; core: FakeCoreClient } {
  const core = new FakeCoreClient();
  const verifier = new FakeStaffTokenVerifier();
  verifier.claimsByToken.set(STAFF_TOKEN, { staffId: ID, sessionId: 'session-1' });
  const app = Fastify();
  registerDashboardRoutes(app, { coreClient: core, staffTokenVerifier: verifier });
  return { app, core };
}

const VALID = [
  ['GET', '/staff/companies', undefined],
  ['GET', '/staff/usage/overview', undefined],
  ['GET', '/staff/usage/portal', undefined],
  [
    'POST',
    '/staff/usage/portal-events',
    {
      sessionId: '64000000-0000-4000-8000-000000000001',
      events: [{ event: 'page_viewed', page: 'jobs', at: '2026-11-23T10:00:00.000Z' }],
    },
  ],
  ['GET', '/staff/research-contact', undefined],
  ['PUT', '/staff/research-contact', { agreed: true, version: 1 }],
  ['GET', '/staff/research-contacts', undefined],
  ['POST', '/staff/companies', { id: ACME, name: 'Acme' }],
  ['GET', '/staff/invite-codes', undefined],
  ['POST', '/staff/invite-codes', undefined],
  ['GET', '/staff/hazard-reports', undefined],
  ['DELETE', `/staff/hazard-reports/${ID}`, undefined],
  ['GET', `/staff/fleet/companies/${ACME}/vehicles`, undefined],
  ['POST', `/staff/fleet/companies/${ACME}/vehicles`, { ...VEHICLE, companyId: ACME }],
  ['PUT', `/staff/fleet/vehicles/${ID}`, VEHICLE],
  ['DELETE', `/staff/fleet/vehicles/${ID}`, undefined],
  ['GET', `/staff/fleet/companies/${ACME}/driver-links`, undefined],
  ['POST', `/staff/fleet/companies/${ACME}/driver-links`, { identifier: 'pat@example.com' }],
  ['POST', `/staff/fleet/driver-links/${ID}/approve`, undefined],
  ['POST', `/staff/fleet/driver-links/${ID}/decline`, undefined],
  ['POST', `/staff/fleet/driver-links/${ID}/remove`, undefined],
  ['PUT', `/staff/fleet/driver-links/${ID}/label`, { label: 'Dave (artic 3)' }],
  [
    'PUT',
    `/staff/fleet/driver-links/${ID}/vehicle`,
    { usualVehicleId: ID, cover: { vehicleId: ID, until: '2026-12-12' } },
  ],
  ['GET', `/staff/fleet/companies/${ACME}/code`, undefined],
  ['POST', `/staff/fleet/companies/${ACME}/code/regenerate`, undefined],
  ['GET', `/staff/jobs/companies/${ACME}/jobs`, undefined],
  ['POST', `/staff/jobs/companies/${ACME}/jobs`, JOB],
  [
    'POST',
    `/staff/jobs/companies/${ACME}/report`,
    { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' },
  ],
  ['GET', `/staff/places/companies/${ACME}/places`, undefined],
  [
    'POST',
    `/staff/places/companies/${ACME}/places`,
    {
      id: ID,
      companyId: ACME,
      category: 'farm',
      name: 'Smith Farm',
      location: { lat: 54.95, lon: -2.2 },
    },
  ],
  ['PUT', `/staff/places/${ID}`, { note: 'Gate on the left' }],
  ['DELETE', `/staff/places/${ID}`, undefined],
  ['GET', '/staff/places/reported', undefined],
  ['POST', '/staff/what3words/to-location', { words: 'filled.count.soap' }],
  ['GET', '/staff/maintenance/my-reminders', undefined],
  ['PUT', '/staff/maintenance/my-reminders', { channel: 'email', mobile: '07700 900123' }],
  ['GET', `/staff/maintenance/companies/${ACME}/reminder-settings`, undefined],
  ['PUT', `/staff/maintenance/companies/${ACME}/reminder-settings`, { channel: 'both' }],
  ['GET', '/staff/sos?status=open', undefined],
  ['GET', '/staff/sos?status=all', undefined],
  ['POST', `/staff/sos/${ID}/resolve`, undefined],
  ['POST', `/staff/places/${ID}/moderate`, { decision: 'make_private' }],
  ['GET', `/staff/jobs/companies/${ACME}/positions`, undefined],
  ['GET', '/staff/hazard-reports/moderation-queue', undefined],
  ['POST', `/staff/hazard-reports/${ID}/moderate`, { action: 'reject' }],
  ['GET', `/staff/hazard-reports/${ID}/decisions`, undefined],
  ['GET', `/staff/jobs/companies/${ACME}/etas`, undefined],
  ['GET', `/staff/companies/${ID}/settings`, undefined],
  ['PUT', `/staff/companies/${ID}/settings`, { photoRetentionMonths: 6 }],
  ['GET', `/staff/companies/${ID}/account-state`, undefined],
  ['PUT', `/staff/companies/${ID}/account-state`, { status: 'paused', note: 'no payment details' }],
  [
    'PUT',
    `/staff/companies/${ID}/account-state`,
    { status: 'trial', trialEndsOn: '2027-01-31', hold: true, note: '' },
  ],
  ['POST', `/staff/companies/${ID}/account-emails`, { kind: 'paused', to: 'me' }],
  ['GET', `/staff/companies/${ID}/account-history`, undefined],
  ['POST', '/staff/account-rules/run', undefined],
  ['GET', '/staff/payments/status', undefined],
  ['POST', '/staff/payments/setup', undefined],
  ['POST', '/staff/payments/collect', { invoiceId: ID }],
  ['GET', `/staff/companies/${ID}/payments`, undefined],
  ['GET', '/staff/company/account-state', undefined],
  ['GET', '/staff/account-settings', undefined],
  [
    'PUT',
    '/staff/account-settings',
    { defaultTrialDays: 30, graceDays: 14, automation: 'no_pause' },
  ],
  ['GET', `/staff/jobs/${ID}`, undefined],
  ['GET', `/staff/jobs/${ID}/proof-of-delivery`, undefined],
  ['GET', `/staff/jobs/${ID}/signature`, undefined],
  ['POST', `/staff/jobs/${ID}/route-preview`, { vehicleId: 'vehicle-1' }],
  ['POST', `/staff/jobs/${ID}/assign`, { driverId: 'driver-1', vehicleId: 'vehicle-1' }],
  ['POST', `/staff/jobs/${ID}/cancel`, undefined],
] as const;

describe('a proof-of-delivery photo for one stop of a job', () => {
  it('passes the stop on to core', async () => {
    const { app, core } = buildApp();
    core.nextResponse = { status: 200, body: {} };
    await app.inject({
      method: 'GET',
      url: `/staff/jobs/${ID}/proof-of-delivery?stop=2`,
      headers: AUTH,
    });
    expect(core.calls[0]).toMatchObject({ path: `/staff/jobs/${ID}/proof-of-delivery?stop=2` });
  });

  it('400s a stop that is not a number, without calling core', async () => {
    const { app, core } = buildApp();
    const res = await app.inject({
      method: 'GET',
      url: `/staff/jobs/${ID}/proof-of-delivery?stop=abc`,
      headers: AUTH,
    });
    expect(res.statusCode).toBe(400);
    expect(core.calls).toEqual([]);
  });
});

describe('tachograph files', () => {
  const unit = {
    kind: 'vehicle_unit',
    vehicleId: ID,
    fileName: 'V.ddd',
    downloadedOn: '2026-11-20',
    dataBase64: 'AAEC',
  };

  it('forwards the choices, the list, an upload, a download and a delete to core with the token', async () => {
    for (const [method, url, payload] of [
      ['GET', `/staff/tachograph/companies/${ACME}/settings`, undefined],
      [
        'PUT',
        `/staff/tachograph/companies/${ACME}/settings`,
        { driversMaySend: true, retentionMonths: 12 },
      ],
      ['GET', `/staff/tachograph/companies/${ACME}/files`, undefined],
      ['GET', `/staff/tachograph/companies/${ACME}/history/driver_card/${ID}`, undefined],
      [
        'GET',
        `/staff/tachograph/companies/${ACME}/activity/${ID}?from=2026-11-01&to=2026-11-14`,
        undefined,
      ],
      [
        'PUT',
        `/staff/tachograph/companies/${ACME}/drivers/${ID}/rules`,
        { ruleSet: 'gb_domestic' },
      ],
      ['POST', `/staff/tachograph/companies/${ACME}/files`, unit],
      ['GET', `/staff/tachograph/companies/${ACME}/files/${ID}`, undefined],
      ['DELETE', `/staff/tachograph/companies/${ACME}/files/${ID}`, undefined],
    ] as const) {
      const { app, core } = buildApp();
      core.nextResponse = { status: 200, body: { relayed: true } };
      const response = await app.inject({
        method,
        url,
        ...(payload === undefined ? {} : { payload }),
        headers: AUTH,
      });
      expect(response.statusCode).toBe(200);
      expect(core.calls[0]).toMatchObject({
        method,
        path: url,
        authorization: `Bearer ${STAFF_TOKEN}`,
      });
    }
  });

  it('400s a card file that names no driver, a retention under 12 months and a bad file id, without calling core', async () => {
    const { app, core } = buildApp();
    const bad = [
      [
        'POST',
        `/staff/tachograph/companies/${ACME}/files`,
        { ...unit, kind: 'driver_card', vehicleId: undefined },
      ],
      [
        'PUT',
        `/staff/tachograph/companies/${ACME}/settings`,
        { driversMaySend: true, retentionMonths: 6 },
      ],
      ['GET', `/staff/tachograph/companies/${ACME}/files/not-an-id`, undefined],
      ['PUT', `/staff/tachograph/companies/${ACME}/drivers/${ID}/rules`, { ruleSet: 'eu' }],
      ['PUT', `/staff/fleet/driver-links/${ID}/vehicle`, { usualVehicleId: ID }],
    ] as const;
    for (const [method, url, payload] of bad) {
      const response = await app.inject({
        method,
        url,
        ...(payload === undefined ? {} : { payload }),
        headers: AUTH,
      });
      expect(response.statusCode).toBe(400);
    }
    expect(core.calls).toEqual([]);
  });
});

describe('the moved dashboard pages (P2-M1.12c)', () => {
  it.each(VALID)(
    '%s %s forwards to the same core path with the token, relaying core as it is',
    async (method, url, payload) => {
      const { app, core } = buildApp();
      core.nextResponse = { status: 403, body: { tag: 'Forbidden', requestId: 'x' } };

      const res = await app.inject({
        method,
        url,
        headers: AUTH,
        ...(payload === undefined ? {} : { payload }),
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ tag: 'Forbidden', requestId: 'x' });
      expect(core.calls).toHaveLength(1);
      expect(core.calls[0]).toMatchObject({
        method,
        path: url,
        authorization: `Bearer ${STAFF_TOKEN}`,
      });
      if (payload !== undefined) expect(core.calls[0]?.body).toEqual(payload);
    },
  );

  it.each(VALID)(
    '%s %s 401s without a valid staff token, never calling core',
    async (method, url) => {
      const { app, core } = buildApp();
      const missing = await app.inject({ method, url });
      expect(missing.statusCode).toBe(401);
      const forged = await app.inject({ method, url, headers: { authorization: 'Bearer forged' } });
      expect(forged.statusCode).toBe(401);
      expect(core.calls).toEqual([]);
    },
  );

  it.each([
    ['DELETE', '/staff/hazard-reports/1', undefined],
    ['GET', '/staff/fleet/companies/acme/vehicles', undefined],
    ['POST', `/staff/fleet/companies/${ACME}/vehicles`, { companyId: ACME, name: 'No sizes' }],
    ['POST', `/staff/fleet/companies/${ACME}/driver-links`, { identifier: '' }],
    ['POST', '/staff/fleet/driver-links/not-a-uuid/approve', undefined],
    [
      'PUT',
      `/staff/fleet/vehicles/${ID}`,
      { ...VEHICLE, dimensions: { ...DIMENSIONS, heightM: -1 } },
    ],
    ['POST', '/staff/companies', { name: 'No id' }],
    ['PUT', `/staff/companies/${ID}/account-state`, { status: 'frozen', note: '' }],
    [
      'PUT',
      `/staff/companies/${ID}/account-state`,
      { status: 'trial', trialEndsOn: 'soon', note: '' },
    ],
    ['PUT', '/staff/account-settings', { defaultTrialDays: 0, graceDays: 14, automation: 'off' }],
    [
      'PUT',
      '/staff/account-settings',
      { defaultTrialDays: 30, graceDays: 14, automation: 'sometimes' },
    ],
    ['POST', `/staff/companies/${ID}/account-emails`, { kind: 'free_beer', to: 'company' }],
    ['POST', `/staff/companies/${ID}/account-emails`, { kind: 'paused', to: 'everyone' }],
    ['POST', '/staff/payments/collect', { invoiceId: 'not-a-uuid' }],
    ['GET', '/staff/companies/not-a-uuid/payments', undefined],
    ['GET', '/staff/usage/everything', undefined],
    [
      'POST',
      '/staff/usage/portal-events',
      {
        sessionId: '64000000-0000-4000-8000-000000000001',
        events: [
          { event: 'page_viewed', page: '/fleet/jobs?reg=AB12CDE', at: '2026-11-23T10:00:00.000Z' },
        ],
      },
    ],
    ['PUT', '/staff/research-contact', { agreed: 'yes', version: 1 }],
    ['PUT', '/staff/research-contact', { agreed: true }],
    ['GET', '/staff/jobs/companies/acme/jobs', undefined],
    ['POST', `/staff/jobs/companies/${ACME}/jobs`, { ...JOB, stops: [] }],
    ['POST', '/staff/jobs/not-a-uuid/assign', undefined],
  ] as const)('%s %s 400s a bad id or body without calling core', async (method, url, payload) => {
    const { app, core } = buildApp();
    const res = await app.inject({
      method,
      url,
      headers: AUTH,
      ...(payload === undefined ? {} : { payload }),
    });
    expect(res.statusCode).toBe(400);
    expect(core.calls).toEqual([]);
  });
});

describe('sending a sales email from the notebook', () => {
  it('forwards the email and core’s refusal reason to the portal', async () => {
    const { app, core } = buildApp();
    core.nextResponse = { status: 409, body: { tag: 'NotAllowed', reason: 'too_soon' } };
    const res = await app.inject({
      method: 'POST',
      url: `/staff/sales/prospects/${ID}/send-email`,
      headers: AUTH,
      payload: { kind: 'cold', subject: 'A quick question', body: 'Hello' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ tag: 'NotAllowed', reason: 'too_soon' });
    expect(core.calls[0]).toMatchObject({
      method: 'POST',
      path: `/staff/sales/prospects/${ID}/send-email`,
    });
  });

  it('400s an unknown kind or an empty subject without calling core', async () => {
    const { app, core } = buildApp();
    for (const payload of [
      { kind: 'blast', subject: 'Hi', body: 'Hello' },
      { kind: 'cold', subject: '', body: 'Hello' },
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: `/staff/sales/prospects/${ID}/send-email`,
        headers: AUTH,
        payload,
      });
      expect(res.statusCode).toBe(400);
    }
    expect(core.calls).toEqual([]);
  });

  it('reports whether sending is switched on', async () => {
    const { app, core } = buildApp();
    core.nextResponse = { status: 200, body: { enabled: false, dailyCap: 20 } };
    const res = await app.inject({
      method: 'GET',
      url: '/staff/sales/email-status',
      headers: AUTH,
    });
    expect(res.json()).toEqual({ enabled: false, dailyCap: 20 });
    expect(core.calls[0]).toMatchObject({ path: '/staff/sales/email-status' });
  });
});
