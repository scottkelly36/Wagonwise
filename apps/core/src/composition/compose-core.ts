import { makeId } from '../shared/brand.js';
import { err, ok } from '../shared/result.js';
import { trialFirmStarter } from './trial-firm.js';
import type { FastifyInstance } from 'fastify';
import { Kysely, PostgresDialect } from 'kysely';
import type { Config } from '../config.js';
import { createChecksModule, type UntypedDb as ChecksUntypedDb } from '../modules/checks/api.js';
import { createUsageModule, type UntypedDb as UsageUntypedDb } from '../modules/usage/api.js';
import { createEmailAlertsModule } from '../modules/emailalerts/api.js';
import { createAuditModule, type UntypedDb as AuditUntypedDb } from '../modules/audit/api.js';
import {
  createAnnouncementsModule,
  type UntypedDb as AnnouncementsUntypedDb,
} from '../modules/announcements/api.js';
import {
  createReferralsModule,
  type UntypedDb as ReferralsUntypedDb,
} from '../modules/referrals/api.js';
import {
  createSalesModule,
  ZohoSalesMailer,
  type UntypedDb as SalesUntypedDb,
} from '../modules/sales/api.js';
import { createSignupsModule, type UntypedDb as SignupsUntypedDb } from '../modules/signups/api.js';
import { createCostingModule, type UntypedDb as CostingUntypedDb } from '../modules/costing/api.js';
import { createHoursModule, type UntypedDb as HoursUntypedDb } from '../modules/hours/api.js';
import {
  createTachographModule,
  ExpoDriverPusher,
  type UntypedDb as TachographUntypedDb,
} from '../modules/tachograph/api.js';
import {
  createMaintenanceModule,
  CombinedVehicleLookup,
  DvlaVehicleEnquiry,
  DvsaMotHistory,
  NotConfiguredVehicleLookup,
  type VehicleLookup,
  type UntypedDb as MaintenanceUntypedDb,
} from '../modules/maintenance/api.js';
import {
  createLocalStaffAccessTokenVerifier,
  type AccessTokenVerifier,
  type StaffAccessTokenVerifier,
} from '../host/access-token-verifier.js';
import { buildApp } from '../host/build-app.js';
import {
  createCompaniesModule,
  type CompaniesModule,
  type UntypedDb as CompaniesUntypedDb,
} from '../modules/companies/api.js';
import {
  createCongestionModule,
  type UntypedDb as CongestionUntypedDb,
} from '../modules/congestion/api.js';
import { RESEARCH_CONTACT_WORDING } from '@wagonwise/contracts/feedback';
import {
  createFeedbackModule,
  type UntypedDb as FeedbackUntypedDb,
} from '../modules/feedback/api.js';
import { createFleetModule, type UntypedDb as FleetUntypedDb } from '../modules/fleet/api.js';
import {
  createHazardsModule,
  type HazardParser,
  type UntypedDb as HazardsUntypedDb,
} from '../modules/hazards/api.js';
import {
  createIdentityModule,
  type OtpSender,
  type TokenSigner,
  type UntypedDb,
} from '../modules/identity/api.js';
import {
  createJobsModule,
  ExpoDriverNotifier,
  type DriverNotifier,
  type UntypedDb as JobsUntypedDb,
} from '../modules/jobs/api.js';
import { createCamerasModule, type UntypedDb as CamerasUntypedDb } from '../modules/cameras/api.js';
import {
  createFuelPricesModule,
  type UntypedDb as FuelPricesUntypedDb,
} from '../modules/fuelprices/api.js';
import {
  createClosuresModule,
  type UntypedDb as ClosuresUntypedDb,
} from '../modules/closures/api.js';
import { createParkingModule, type UntypedDb as ParkingUntypedDb } from '../modules/parking/api.js';
import { createTrafficModule } from '../modules/traffic/api.js';
import { createWeatherModule } from '../modules/weather/api.js';
import { createSosModule, type UntypedDb as SosUntypedDb } from '../modules/sos/api.js';
import { createWhat3wordsModule } from '../modules/what3words/api.js';
import { createBillingModule, type UntypedDb as BillingUntypedDb } from '../modules/billing/api.js';
import { limitHandler } from './limit-alert.js';
import { trafficProblemHandler } from './traffic-alert.js';
import { vehicleLimit } from './vehicle-capacity.js';
import { mergeVehicleUse } from './vehicle-use.js';
import {
  createPaymentsModule,
  StripePaymentProvider,
  type PaymentsModule,
  type UntypedDb as PaymentsUntypedDb,
} from '../modules/payments/api.js';
import { createPlacesModule, type UntypedDb as PlacesUntypedDb } from '../modules/places/api.js';
import {
  createRoutingModule,
  type PushNotifier,
  type UntypedDb as RoutingUntypedDb,
} from '../modules/routing/api.js';
import { createDb, createPool } from '../platform/db.js';
import { deterministicUuid } from '../platform/deterministic-id.js';
import { OutboxDispatcher, type OutboxEventHandler } from '../platform/outbox-dispatcher.js';
import { PeriodicTasks } from '../platform/periodic-task.js';
import { PostgresDataScopes } from '../platform/postgres-data-scopes.js';
import { PostgresUnitOfWork } from '../platform/postgres-unit-of-work.js';
import { SystemClock } from '../platform/system-clock.js';
import { UuidIdGenerator } from '../platform/uuid-id-generator.js';
import type { Clock } from '../shared/ports/clock.js';
import type { DataScopes } from '../shared/ports/data-scope.js';
import type { IdGenerator } from '../shared/ports/id-generator.js';
import type { UnitOfWork } from '../shared/ports/unit-of-work.js';

/** The MOT and road tax lookup the settings allow: DVSA for the MOT, DVLA for the tax, both, or neither. */
function vehicleLookupFor(config: Config): VehicleLookup {
  const sources: VehicleLookup[] = [];
  if (config.dvsaMot !== undefined) sources.push(new DvsaMotHistory(config.dvsaMot));
  if (config.dvlaVesApiKey !== undefined)
    sources.push(new DvlaVehicleEnquiry(config.dvlaVesApiKey));
  if (sources.length === 0) return new NotConfiguredVehicleLookup();
  return sources.length === 1 ? (sources[0] as VehicleLookup) : new CombinedVehicleLookup(sources);
}

/** Real adapters by default; tests substitute fakes here rather than mocking modules. */
export interface CoreOverrides {
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  readonly unitOfWork?: UnitOfWork;
  readonly dataScopes?: DataScopes;
  readonly db?: UntypedDb;
  readonly tokenSigner?: TokenSigner;
  /** Defaults to a `ChannelRoutingOtpSender` splitting phone identifiers to
   *  `ClickSendOtpSender`/`ConsoleOtpSender` and email identifiers to
   *  `ResendOtpSender`/`ConsoleOtpSender` (per `config.clickSendUsername`/`clickSendApiKey`/
   *  `resendApiKey`) inside `createIdentityModule` itself — same reasoning as `pushNotifier`
   *  below: a test substitutes a fake here rather than letting a real SMS/email reach
   *  ClickSend's/Resend's actual endpoint. */
  readonly otpSender?: OtpSender | undefined;
  readonly accessTokenVerifier?: AccessTokenVerifier;
  readonly staffAccessTokenVerifier?: StaffAccessTokenVerifier;
  /** Defaults to `routing.eventHandlers` (M6.4's reroute-detection handlers) — tests substitute
   *  their own list here the same way they substitute every other override, entirely replacing
   *  the real handlers rather than adding to them. */
  readonly eventHandlers?: readonly OutboxEventHandler[];
  /** Defaults to `ExpoPushNotifier` (M6.5) inside `createRoutingModule` itself — same reasoning
   *  as `otpSender` above: a test substitutes a fake here rather than letting a real push reach
   *  Expo's actual endpoint (M6.7's end-to-end reroute test). */
  readonly pushNotifier?: PushNotifier | undefined;
  /** Defaults to `ExpoDriverNotifier` over identity's registered devices: tells a driver a job was assigned. A test
   *  substitutes a fake here so no real push can leave. */
  readonly driverNotifier?: DriverNotifier | undefined;
  /** Defaults to `AnthropicHazardParser`/`NullHazardParser` (per `config.anthropicApiKey`) inside
   *  `createHazardsModule` itself — same reasoning as `pushNotifier` above: a test substitutes a
   *  fake here rather than letting a real call reach Anthropic's actual endpoint (M7.1). */
  readonly hazardParser?: HazardParser | undefined;
}

export interface Core {
  readonly app: FastifyInstance;
  /** Closes the app and the database pool. `main.ts` calls this on SIGINT/SIGTERM. */
  close(): Promise<void>;
}

/** Staff tokens are verified with the same public key identity signs with. Building a verifier
 *  is async (`importJWK`) and `composeCore` isn't, so it's built on first use. */
function lazyStaffVerifier(tokenSigner: TokenSigner): StaffAccessTokenVerifier {
  let verifier: Promise<StaffAccessTokenVerifier> | undefined;
  return {
    async verify(token) {
      verifier ??= tokenSigner.publicJwk().then(createLocalStaffAccessTokenVerifier);
      return (await verifier).verify(token);
    },
  };
}

/**
 * The composition root: the one place that knows which concrete adapter satisfies which port
 * (AGENTS.md rule 5). Manual wiring, no DI container. Each bounded context adds a
 * `createXModule(deps)` call here as it lands — identity as of M1.5.
 *
 * `tokenSigner` and `accessTokenVerifier` are passed in already built rather than constructed
 * here, because building either is async (key generation/import, or `importJWK`) and this
 * function is not — `main.ts` awaits both once at boot, `compose-core.test.ts` passes fakes.
 */
export function composeCore(
  config: Config,
  tokenSigner: TokenSigner,
  accessTokenVerifier: AccessTokenVerifier,
  overrides: CoreOverrides = {},
): Core {
  const clock = overrides.clock ?? new SystemClock();
  const ids = overrides.ids ?? new UuidIdGenerator();
  // Requests are served as `wagonwise_app` when APP_DATABASE_URL is set (P2-M1.7), so RLS
  // applies; migrations run separately (`scripts/migrate.ts`) on DATABASE_URL, the owner.
  const pool = createPool(config.appDatabaseUrl ?? config.databaseUrl);
  // Every Kysely instance below is built on `postgresScopes.pool`, not `pool` directly, so a
  // query made inside `dataScopes.run` joins that scope's transaction (and its RLS settings).
  const postgresScopes = new PostgresDataScopes(pool);
  const dataScopes = overrides.dataScopes ?? postgresScopes;
  // One pool, two typed views: platform's own (empty) Database schema for the UnitOfWork, and
  // identity's untyped view for its raw-sql repositories (decision 26). Both wrap the same
  // underlying pg.Pool (cheap — Kysely instances are lightweight, the pool is what's stateful),
  // but Kysely<Database> is not assignable to Kysely<Record<string, unknown>> (its methods use
  // the schema type both co- and contravariantly), so this needs its own instance, not a cast.
  const platformDb = createDb(postgresScopes.pool);
  const identityDb: UntypedDb =
    overrides.db ??
    new Kysely<Record<string, unknown>>({
      dialect: new PostgresDialect({ pool: postgresScopes.pool }),
    });
  const unitOfWork = overrides.unitOfWork ?? new PostgresUnitOfWork(platformDb);

  // Staff accounts live in `companies`, which is built after identity and hazards (it needs
  // identity's code sender and token signer). Their staff-only admin screens (P2-M1.12c) ask
  // "who is this staff member?" per request, long after composition, so they get a function that
  // reaches `companies` once it exists, rather than a construction-order cycle.
  const composed: { companies?: CompaniesModule; payments?: PaymentsModule } = {};
  const staffCaller = (staffId: string) => {
    if (composed.companies === undefined) throw new Error('companies module not composed yet');
    return composed.companies.getStaffCaller(staffId);
  };
  const isPlatformStaff = async (staffId: string) =>
    (await staffCaller(staffId))?.kind === 'platform';

  const identity = createIdentityModule({
    db: identityDb,
    clock,
    ids,
    unitOfWork,
    tokenSigner: overrides.tokenSigner ?? tokenSigner,
    clickSendUsername: config.clickSendUsername,
    clickSendApiKey: config.clickSendApiKey,
    resendApiKey: config.resendApiKey,
    resendFromEmail: config.resendFromEmail,
    resendReplyTo: config.resendReplyTo,
    otpSender: overrides.otpSender,
    inviteRequired: config.driverInviteRequired,
    newDriversPerDay: config.newDriverDailyLimit,
    otpTextsPerDay: config.otpSmsDailyLimit,
    // Sign-up that needs no invite code is guarded by a limit on new accounts and one on texts: when either turns someone away the owner is
    // emailed (at most once every few hours for each), so a surge or a bot is heard about. `app` is built further down; this only runs on a request.
    onLimitReached: limitHandler({
      now: () => clock.now(),
      log: (what) => app.log.warn({ what }, 'sign-up limit reached'),
      email:
        config.alertEmail === undefined
          ? undefined
          : (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
    }),
    passwordSignIn: config.driverPasswordSignIn,
    reviewAccount: config.reviewAccount,
    googleClientIds: config.googleOauthClientIds,
    appleClientIds: config.appleClientIds,
    platformStaff: { isPlatformStaff },
    // Called when a driver deletes their account, long after every module below is built. Each
    // part is safe to run twice, and the account is only scrubbed once all of them have succeeded.
    driverDataEraser: {
      erase: async ({ driverId, identifier }) => {
        await routing.eraseDriverData(driverId);
        await feedback.eraseDriverData(driverId);
        await fleet.eraseDriverData(driverId, identifier);
        await places.eraseDriverData(driverId);
        await parking.eraseDriverData(driverId);
        await hours.eraseDriverData(driverId);
        await sos.eraseDriverData(driverId);
        await announcements.eraseDriverData(driverId);
        await referrals.eraseDriverData(driverId);
      },
    },
  });
  // Same underlying pool, same untyped-Kysely shape as identity's — structurally the same type
  // (Kysely<Record<string, unknown>>, no branding), so one instance serves both modules; unlike
  // platformDb vs identityDb, there's no Kysely<Database> variance problem here to work around.
  const routingDb: RoutingUntypedDb = identityDb;
  const hazardsDb: HazardsUntypedDb = identityDb;
  const feedbackDb: FeedbackUntypedDb = identityDb;
  const congestionDb: CongestionUntypedDb = identityDb;
  const companiesDb: CompaniesUntypedDb = identityDb;
  const parkingDb: ParkingUntypedDb = identityDb;
  const camerasDb: CamerasUntypedDb = identityDb;
  const fuelPricesDb: FuelPricesUntypedDb = identityDb;
  const closuresDb: ClosuresUntypedDb = identityDb;
  const placesDb: PlacesUntypedDb = identityDb;
  const billingDb: BillingUntypedDb = identityDb;
  const paymentsDb: PaymentsUntypedDb = identityDb;
  const checksDb: ChecksUntypedDb = identityDb;
  const maintenanceDb: MaintenanceUntypedDb = identityDb;
  const hoursDb: HoursUntypedDb = identityDb;
  const costingDb: CostingUntypedDb = identityDb;
  const signupsDb: SignupsUntypedDb = identityDb;
  const salesDb: SalesUntypedDb = identityDb;
  const announcementsDb: AnnouncementsUntypedDb = identityDb;
  const referralsDb: ReferralsUntypedDb = identityDb;
  const auditDb: AuditUntypedDb = identityDb;
  const usageDb: UsageUntypedDb = identityDb;
  const fleetDb: FleetUntypedDb = identityDb;
  const jobsDb: JobsUntypedDb = identityDb;

  // hazards and identity both built before routing: routing's HazardAvoidanceQueryAdapter (M3.5)
  // and its reroute-detection handlers (M6.4) both wrap the other modules' facades — the same
  // "one module's composition needing another module's instance" case.
  const hazards = createHazardsModule({
    db: hazardsDb,
    clock,
    ids,
    anthropicApiKey: config.anthropicApiKey,
    hazardParser: overrides.hazardParser,
    admins: { isAdmin: isPlatformStaff },
  });
  // congestion and traffic are built before routing too: its faster-route check reads both.
  const congestion = createCongestionModule({
    db: congestionDb,
    clock,
    callers: { getCaller: staffCaller },
  });
  // Live traffic (TomTom). Read by routing's faster-route check (docs/history/log-archive.md, 2026-10-10).
  const traffic = createTrafficModule({
    clock,
    tomtomApiKey: config.tomtomApiKey,
    dailyRequestLimit: config.trafficDailyRequestLimit,
    cacheTtlMs: config.trafficCacheTtlMs,
    incidentCacheTtlMs: config.trafficIncidentCacheTtlMs,
    // A failed TomTom call (a refused key, an outage) or the day's allowance running out is logged, and the owner is emailed (at most once
    // every few hours for each kind), so it is not silent. `app` is built further down; this only runs on a request, after it exists.
    onProblem: trafficProblemHandler({
      now: () => clock.now(),
      log: (what, error) =>
        app.log.warn(
          { err: error, what },
          'live traffic: provider call failed or allowance used up',
        ),
      email:
        config.alertEmail === undefined
          ? undefined
          : (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
    }),
  });
  // what3words: three words to a spot and a spot to three words (the driver app's Where to? screen, and SOS).
  const what3words = createWhat3wordsModule({
    apiKey: config.what3wordsApiKey,
    // A refused key or an outage is logged, so it is not silent. `app` is built further down; this only runs on a request.
    onProblem: (what, detail) => app.log.warn({ detail, what }, 'what3words lookup failed'),
  });
  const cameras = createCamerasModule({ db: camerasDb });
  // Pump prices from GOV.UK Fuel Finder, kept as our own copy by a job below. Unset credentials mean no job and no requests.
  const fuelPrices = createFuelPricesModule({
    db: fuelPricesDb,
    clock,
    credentials: config.fuelFinder,
    // `app` is built further down; this only runs when a refresh fails, long after boot.
    onProblem: (what, detail) => app.log.warn({ detail, what }, 'fuel prices: Fuel Finder problem'),
  });
  // Road and lane closures from National Highways, kept as our own copy by a job below. No key means no job and no requests.
  const closures = createClosuresModule({
    db: closuresDb,
    clock,
    settings: config.nationalHighways,
    // `app` is built further down; this only runs when a refresh fails, long after boot.
    onProblem: (what, detail) =>
      app.log.warn({ detail, what }, 'closures: National Highways problem'),
  });
  const routing = createRoutingModule({
    db: routingDb,
    ids,
    clock,
    valhallaUrl: config.valhallaUrl,
    fuelPricePerLitreGBP: config.fuelPricePerLitreGBP,
    expoAccessToken: config.expoAccessToken,
    hazards,
    closures,
    cameras,
    identity,
    congestion,
    traffic,
    pushNotifier: overrides.pushNotifier,
  });
  const feedback = createFeedbackModule({
    db: feedbackDb,
    clock,
    ids,
    callers: { getCaller: staffCaller },
    dataScopes,
    researchContactEnabled: config.researchContactEnabled,
    researchWordingVersion: RESEARCH_CONTACT_WORDING.version,
    staffLabels: {
      describe: (staffIds) => {
        if (composed.companies === undefined) throw new Error('companies module not composed yet');
        return composed.companies.describeStaff(staffIds);
      },
    },
    driverLabels: {
      labelsFor: async (driverIds) => {
        const entries = await Promise.all(
          driverIds.map(async (id) => {
            const label =
              (await identity.getDriverName(id)) ?? (await identity.getDriverIdentifier(id));
            return [id, label] as const;
          }),
        );
        return new Map(
          entries.flatMap(([id, label]) => (label === null ? [] : [[id, label] as const])),
        );
      },
    },
  });
  const companies = createCompaniesModule({
    db: companiesDb,
    clock,
    ids,
    identity,
    dataScopes,
    staffSecretKey: config.staffSecretKey,
    dashboardUrl: config.dashboardUrl,
    // Each email to a company about its account is copied to the owner as a short notice, when an alert address is set.
    ownerNotice:
      config.alertEmail === undefined
        ? undefined
        : {
            send: (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
          },
    // Whether a company has payment details on file; payments is built after billing, so this is read only when called.
    payments: {
      hasPaymentMethod: (companyId) => {
        if (composed.payments === undefined) throw new Error('payments module not composed yet');
        return composed.payments.hasPaymentMethod(companyId);
      },
    },
  });
  composed.companies = companies;
  const parking = createParkingModule({
    db: parkingDb,
    clock,
    ids,
    callers: { getCaller: staffCaller },
  });
  const billing = createBillingModule({
    db: billingDb,
    clock,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
    companies: {
      list: async () => {
        const trialEnds = await companies.listTrialEnds();
        return (await companies.listCompanyNames()).map((c) => ({
          id: makeId<'CompanyId'>(c.id),
          name: c.name,
          // A company on a free trial is not billed for a month the trial covers.
          trialEndsOn: trialEnds.get(c.id) ?? null,
        }));
      },
    },
    // The monthly run tells the owner (at their alert address, when one is set) that last month's invoices are drafted.
    tellOwner:
      config.alertEmail === undefined
        ? undefined
        : (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
    portalAddress: config.dashboardUrl,
    // fleet is built just below and needs billing for its capacity check, so this is read only when called.
    vehicles: { countFor: (companyId) => fleet.countVehicles(companyId) },
    // A vehicle was used in a month if it was given a job or had a walk-round check. jobs and checks are built further down, so they are
    // read only when called. A vehicle's first day is the earlier of its first job and its first check.
    vehicleUse: {
      usedBetween: async (companyId, fromDay, toDay) => {
        const [fromJobs, fromChecks] = await Promise.all([
          jobs.vehicleJobDays(companyId, fromDay, toDay),
          checks.vehicleCheckDays(companyId, fromDay, toDay),
        ]);
        return mergeVehicleUse(fromJobs, fromChecks);
      },
    },
  });
  // The payment provider's side of billing. No provider is connected yet (the owner opens the account first), so it is inert: nothing is
  // offered in the portal and every message to the webhook is refused.
  const payments = createPaymentsModule({
    db: paymentsDb,
    clock,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
    ledger: {
      find: (invoiceId) => billing.findInvoiceForCollection(invoiceId),
      countUnpaid: (companyId) => billing.countUnpaidInvoices(companyId),
      settle: (invoiceId) => billing.settleInvoice(invoiceId),
    },
    accounts: { record: (companyId, fact) => companies.recordPaymentFact(companyId, fact) },
    names: {
      nameOf: async (companyId) => (await companies.getCompanyNames([companyId])).get(companyId),
    },
    dashboardUrl: config.dashboardUrl,
    provider:
      config.stripe === undefined
        ? undefined
        : new StripePaymentProvider({
            secretKey: config.stripe.secretKey,
            webhookSecret: config.stripe.webhookSecret,
          }),
    ownerNotice:
      config.alertEmail === undefined
        ? undefined
        : {
            send: (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
          },
  });
  composed.payments = payments;
  const fleet = createFleetModule({
    db: fleetDb,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
    clock,
    driverIdentities: {
      getIdentifier: (driverId) => identity.getDriverIdentifier(driverId),
      getName: (driverId) => identity.getDriverName(driverId),
    },
    companyNames: { namesFor: (ids) => companies.getCompanyNames(ids) },
    // The plan's room until the company has payment details on file, then no limit: it is billed on the vehicles it uses.
    vehicleCapacity: {
      capacityFor: vehicleLimit(
        (companyId) => billing.vehicleCapacityFor(companyId),
        (companyId) => payments.hasPaymentMethod(companyId),
      ),
    },
  });
  const places = createPlacesModule({
    db: placesDb,
    clock,
    dataScopes,
    // A driver's company is whichever they have an active link with, as for jobs.
    membership: {
      isActiveDriverOfCompany: (driverId, companyId) =>
        fleet.isActiveDriverOfCompany(driverId, companyId),
    },
    callers: { getCaller: staffCaller },
    driverIdentities: { getIdentifier: (driverId) => identity.getDriverIdentifier(driverId) },
  });
  // A driver can share their live driving-hours status with a company: off until the firm and the driver both choose.
  const hours = createHoursModule({
    db: hoursDb,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
    driverIdentities: { getIdentifier: (driverId) => identity.getDriverIdentifier(driverId) },
    // The companies a driver is an active member of, and who is on a job now; composition is where fleet and jobs
    // meet hours (AGENTS.md rule 7). `jobs` is built just below, so these are read only when called.
    driverCompanies: {
      activeCompanies: async (driverId, identifier) =>
        (await fleet.activeCompaniesOfDriver(driverId, identifier)).map((c) => ({
          id: makeId<'CompanyId'>(c.id),
          name: c.name,
        })),
    },
    // A paused company's drivers share no hours with it (docs/company-account-states-scope.md).
    companyAccounts: {
      pausedCompanyName: (companyId) => companies.pausedCompanyName(companyId),
    },
    activeJobs: {
      companyOfActiveJob: async (driverId) => {
        const company = await jobs.activeCompanyFor(driverId);
        return company === null ? null : makeId<'CompanyId'>(company);
      },
      driversOnJobs: async (companyId) =>
        (await jobs.activeDriverIds(companyId)).map((id) => makeId<'DriverId'>(id)),
    },
  });
  // Tachograph files: a copy of a driver card or a vehicle unit, kept unaltered for the firm, and the dates the portal's download
  // tracker works from. Composition is where fleet and companies meet it (AGENTS.md rule 7).
  const tachographDb: TachographUntypedDb = identityDb;
  const tachograph = createTachographModule({
    db: tachographDb,
    clock,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
    driverIdentities: { getIdentifier: (driverId) => identity.getDriverIdentifier(driverId) },
    driverCompanies: {
      activeCompanies: async (driverId, identifier) =>
        (await fleet.activeCompaniesOfDriver(driverId, identifier)).map((c) => ({
          id: makeId<'CompanyId'>(c.id),
          name: c.name,
        })),
    },
    roster: {
      isActiveDriver: (companyId, driverId) => fleet.isActiveDriverOfCompany(driverId, companyId),
      hasVehicle: async (companyId, vehicleId) =>
        (await fleet.getVehicleCompanyId(vehicleId)) === companyId,
    },
    // A paused firm takes no files from its drivers (docs/company-account-states-scope.md).
    companyAccounts: {
      pausedCompanyName: (companyId) => companies.pausedCompanyName(companyId),
    },
    // Reminders when a download is coming due: the office by email, a driver who sends files by push. Names are looked up outside any
    // data scope, so the fleet lookup opens its own.
    reminders: {
      directory: {
        driverName: async (driverId) => (await identity.getDriverName(driverId)) ?? 'A driver',
        vehicleName: async (companyId, vehicleId) => {
          const v = await dataScopes.run({ kind: 'company', companyId }, () =>
            fleet.getVehicleSummary(vehicleId),
          );
          if (v === null) return 'A vehicle';
          return v.registration === undefined ? v.name : `${v.name} (${v.registration})`;
        },
      },
      pusher: new ExpoDriverPusher(
        {
          pushTokensFor: (driverId) =>
            identity.getPushTokensForDriver(makeId<'DriverId'>(driverId)),
        },
        config.expoAccessToken,
      ),
      mailer: { send: (to, subject, text) => identity.sendEmail(to, subject, text) },
      dashboardUrl: config.dashboardUrl,
    },
  });
  // SOS: a driver presses and holds a button and the companies they drive for are told where they are, by email and in the portal.
  // Composition is where identity, fleet, jobs, companies and what3words meet it (AGENTS.md rule 7); `jobs` is built further down,
  // so what needs it is read only when called.
  const sosDb: SosUntypedDb = identityDb;
  const sos = createSosModule({
    db: sosDb,
    clock,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
    driverIdentities: { getIdentifier: (driverId) => identity.getDriverIdentifier(driverId) },
    situations: {
      // Reads in the driver's own scope, one query at a time. A driver on a job tells that job's company, with the lorry and the
      // job, if they are still an active member of it; otherwise every company they are an active member of.
      forDriver: async (driverId, identifier) => {
        const name = await identity.getDriverName(driverId);
        const active = await fleet.activeCompaniesOfDriver(driverId, identifier);
        const job = await jobs.activeJobFor(driverId);
        const onJob = job === null ? undefined : active.find((c) => c.id === job.companyId);
        const vehicle =
          onJob !== undefined && job?.vehicleId != null
            ? await fleet.getVehicleSummary(job.vehicleId)
            : null;
        return {
          name: name ?? undefined,
          contact: identifier,
          companies:
            onJob !== undefined && job !== null
              ? [
                  {
                    id: makeId<'CompanyId'>(onJob.id),
                    name: onJob.name,
                    vehicle:
                      vehicle === null
                        ? undefined
                        : { name: vehicle.name, registration: vehicle.registration },
                    jobReference: job.reference,
                  },
                ]
              : active.map((c) => ({ id: makeId<'CompanyId'>(c.id), name: c.name })),
        };
      },
    },
    words: {
      wordsFor: async (point) => {
        const found = await what3words.wordsFor(point);
        return found.ok
          ? { words: found.value.words, nearestPlace: found.value.nearestPlace }
          : undefined;
      },
    },
    contacts: {
      forCompany: async (companyId) => {
        const people = await companies.listFleetContacts(companyId);
        return people.map((p) => ({ name: p.name, email: p.email, privileges: p.privileges }));
      },
    },
    mailer: { send: (to, subject, text) => identity.sendEmail(to, subject, text) },
    portalUrl: config.dashboardUrl,
  });
  // Fuel: a card statement imported and matched to the company's vehicles by registration.
  // The landing page's "register to test" list: public sign-up, and a list for WagonWise staff.
  const signups = createSignupsModule({
    db: signupsDb,
    ids,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
    invites: {
      newInviteCode: () => identity.newInviteCode(),
      sendEmail: (to, subject, text, html) => identity.sendEmail(to, subject, text, html),
    },
    // A firm that registers on the website: a line to the owner (when an alert address is set) and a thank-you to them.
    notify: {
      toOwner: (subject, text) =>
        config.alertEmail === undefined
          ? Promise.resolve()
          : identity.sendEmail(config.alertEmail, subject, text),
      toRegistrant: (to, subject, text) => identity.sendEmail(to, subject, text),
      portalAddress: config.dashboardUrl,
    },
    firms: trialFirmStarter(companies, billing),
  });
  // A vehicle's checks, defects, repairs and maintenance for a period in one report (read-only; reads those contexts' tables).
  const audit = createAuditModule({
    db: auditDb,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
    vehicles: { find: (vehicleId) => fleet.getVehicleSummary(vehicleId) },
    people: {
      // The portal's own convention for a driver: their name, or the sign-in the office already sees.
      driverLabel: async (driverId) =>
        (await identity.getDriverName(driverId)) ?? (await identity.getDriverIdentifier(driverId)),
      companyName: async (companyId) =>
        (await companies.getCompanyNames([companyId])).get(companyId) ?? null,
      staffNames: async (companyId) =>
        new Map((await companies.listFleetContacts(companyId)).map((p) => [p.staffId, p.name])),
    },
  });
  // WagonWise's own sales notebook (firms being approached, a log of each contact): WagonWise staff only.
  const sales = createSalesModule({
    db: salesDb,
    ids,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
    // The Send button is on only when the Zoho mailbox is set up.
    mailer: config.salesMail === undefined ? undefined : new ZohoSalesMailer(config.salesMail),
    dailyEmailCap: config.salesEmailDailyCap,
  });
  // Notes from WagonWise to its drivers about what has changed in the app: written by WagonWise staff, the newest shown once in the driver app.
  const announcements = createAnnouncementsModule({
    db: announcementsDb,
    ids,
    clock,
    callers: { getCaller: staffCaller },
    audience: {
      listPushTargets: () => identity.listPushTargets(),
    },
    expoAccessToken: config.expoAccessToken,
  });
  // Drivers recommending WagonWise to the firm they drive for: a code each, recorded by WagonWise staff when a firm joins.
  const referrals = createReferralsModule({
    db: referralsDb,
    ids,
    clock,
    callers: { getCaller: staffCaller },
    driverLabels: {
      label: async (driverId) =>
        (await identity.getDriverName(driverId)) ?? (await identity.getDriverIdentifier(driverId)),
    },
  });
  // Told by the driver BFF when Resend reports an email that did not get through: logged, and the owner is emailed (if an
  // alert address is set) through the same sender that carries sign-in codes.
  const emailAlerts = createEmailAlertsModule({
    clock,
    alertAddress: config.alertEmail,
    mailer:
      config.alertEmail === undefined
        ? undefined
        : {
            send: (subject, text) => identity.sendEmail(config.alertEmail as string, subject, text),
          },
  });
  // How the app is being used: counts across the app, for WagonWise staff.
  const usage = createUsageModule({
    db: usageDb,
    clock,
    ids,
    dataScopes,
    callers: { getCaller: staffCaller },
  });
  const costing = createCostingModule({
    db: costingDb,
    ids,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
    // The jobs delivered in a month, for the cost of a job; composition is where jobs meets costing (AGENTS.md rule 7).
    // `jobs` is built after this, so it is read only when called.
    jobs: {
      deliveredBetween: async (companyId, from, to) =>
        (await jobs.deliveredBetween(companyId, from, to)).map((j) => ({
          ...j,
          vehicleId: j.vehicleId === undefined ? undefined : makeId<'FleetVehicleId'>(j.vehicleId),
          driverId: j.driverId === undefined ? undefined : makeId<'DriverId'>(j.driverId),
        })),
    },
    // The firm's drivers, named as staff know them (their sign-in). fleet knows who is active; identity knows the name.
    drivers: {
      listForCompany: async (companyId) => {
        const ids = await fleet.activeDriverIdsOfCompany(companyId);
        const named = await Promise.all(
          ids.map(async (id) => ({
            id: makeId<'DriverId'>(id),
            name: (await identity.getDriverIdentifier(makeId<'DriverId'>(id))) ?? 'A driver',
          })),
        );
        return named.sort((a, b) => a.name.localeCompare(b.name));
      },
      belongsToCompany: (driverId, companyId) => fleet.isActiveDriverOfCompany(driverId, companyId),
    },
    vehicles: {
      listForCompany: async (companyId) =>
        (await fleet.listCompanyVehicles(companyId)).map((v) => ({
          id: makeId<'FleetVehicleId'>(v.id),
          name: v.name,
          registration: v.registration,
        })),
      find: async (vehicleId) => {
        const v = await fleet.getVehicleSummary(vehicleId);
        return v === null
          ? null
          : {
              id: makeId<'FleetVehicleId'>(v.id),
              companyId: makeId<'CompanyId'>(v.companyId),
              name: v.name,
              registration: v.registration,
            };
      },
    },
  });
  const maintenance = createMaintenanceModule({
    db: maintenanceDb,
    ids,
    clock,
    dataScopes,
    mailer: { send: (to, subject, text) => identity.sendEmail(to, subject, text) },
    // Reminder texts go through the same ClickSend account as sign-in codes; with none set up, everything goes by email.
    texter: { available: identity.canSendText, send: (to, text) => identity.sendText(to, text) },
    // The defects checks found: read when a repair is booked or finished, in the booker's own request. checks is built
    // after jobs, so this is read only when called.
    defects: {
      find: async (defectId) => {
        const d = await checks.findDefect(defectId);
        return d === null
          ? null
          : {
              id: d.id,
              companyId: makeId<'CompanyId'>(d.companyId),
              vehicleId: d.vehicleId,
              vehicleName: d.vehicleName,
              label: d.label,
              detail: d.detail,
              severity: d.severity,
              status: d.status,
            };
      },
      setStatus: (defectId, status, staffId) => checks.setDefectStatus(defectId, status, staffId),
    },
    // MOT and road tax dates by registration. DVSA's history gives the MOT or annual test (it covers HGVs), DVLA's vehicle record
    // the road tax; each is used when its settings are present, and both are joined when both are. With neither the portal hides
    // the button.
    vehicleLookup: vehicleLookupFor(config),
    dashboardUrl: config.dashboardUrl,
    callers: { getCaller: staffCaller },
    vehicles: {
      listForCompany: async (companyId) =>
        (await fleet.listCompanyVehicles(companyId)).map((v) => ({
          id: makeId<'FleetVehicleId'>(v.id),
          name: v.name,
          registration: v.registration,
        })),
      find: async (vehicleId) => {
        const v = await fleet.getVehicleSummary(vehicleId);
        return v === null
          ? null
          : {
              id: makeId<'FleetVehicleId'>(v.id),
              companyId: makeId<'CompanyId'>(v.companyId),
              name: v.name,
              registration: v.registration,
            };
      },
    },
  });
  const weather = createWeatherModule({ clock, metOfficeApiKey: config.metOfficeApiKey });
  const jobs = createJobsModule({
    db: jobsDb,
    ids,
    clock,
    dataScopes,
    // A driver accepting a job asks the walk-round check rules. checks is built just below (it needs jobs to find the
    // driver's vehicle), so this is read only when called.
    startGate: {
      check: (companyId, vehicleId) => checks.jobStartVerdict(companyId, vehicleId),
    },
    // A driver is pushed a notification when a job is assigned; their phones are identity's registered devices.
    notifier:
      overrides.driverNotifier ??
      new ExpoDriverNotifier(
        { pushTokensFor: (driverId) => identity.getPushTokensForDriver(driverId) },
        config.expoAccessToken,
      ),
    callers: { getCaller: staffCaller },
    drivers: {
      belongsToCompany: (driverId, companyId) => fleet.isActiveDriverOfCompany(driverId, companyId),
    },
    vehicles: {
      belongsToCompany: async (vehicleId, companyId) =>
        (await fleet.getVehicleCompanyId(vehicleId)) === companyId,
    },
    driverIdentities: {
      getIdentifier: (driverId) => identity.getDriverIdentifier(driverId),
      getName: (driverId) => identity.getDriverName(driverId),
    },
    // A paused company's drivers see none of its jobs (docs/company-account-states-scope.md).
    companyAccounts: { pausedCompanyName: (companyId) => companies.pausedCompanyName(companyId) },
    vehicleNames: {
      getName: async (vehicleId) => (await fleet.getVehicle(vehicleId))?.name ?? null,
    },
    // A job is routed for the company vehicle it is assigned to (fleet's dimensions), not a
    // driver's own profile; composition is where those two modules meet (AGENTS.md rule 7).
    navigationProfiles: {
      // The same company vehicle always lands on the same profile for a given driver, so starting a
      // job twice refreshes one profile rather than piling up copies.
      provision: async ({ driverId, vehicleId }) => {
        const vehicle = await fleet.getVehicle(vehicleId);
        if (vehicle === null) return err({ tag: 'VehicleUnavailable' });
        const saved = await routing.upsertVehicleProfile({
          id: deterministicUuid('company-vehicle-profile', driverId, vehicleId),
          driverId,
          name: `Company: ${vehicle.name}`,
          dimensions: vehicle.dimensions,
        });
        return saved.ok
          ? ok({ profileId: saved.value.id, vehicleName: vehicle.name })
          : err({ tag: 'VehicleUnavailable' });
      },
    },
    routes: {
      estimate: async ({ vehicleId, from, to }) => {
        const dimensions = await fleet.getVehicleDimensions(vehicleId);
        if (dimensions === null) return err({ tag: 'RouteUnavailable' });
        const route = await routing.estimateRoute({ origin: from, destination: to, dimensions });
        return route.ok
          ? ok({
              distanceKm: route.value.distanceKm,
              durationMin: route.value.durationMin,
              geometry: route.value.geometry,
            })
          : err({ tag: 'RouteUnavailable' });
      },
    },
  });
  const checks = createChecksModule({
    db: checksDb,
    ids,
    clock,
    dataScopes,
    callers: { getCaller: staffCaller },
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
    // The vehicle on the driver's current job: jobs says which, fleet says whose and what it is called. Both
    // read in the driver's own request scope, which is where this is called from.
    driverVehicle: {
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
      // The vehicles of every company the driver is an active member of, read in the driver's own request scope (migration 0114
      // lets a driver see them).
      companyVehicles: async (driverId) => {
        const identifier = await identity.getDriverIdentifier(driverId);
        if (identifier === null) return [];
        const companies = await fleet.activeCompaniesOfDriver(driverId, identifier);
        const perCompany = await Promise.all(
          companies.map(async (c) =>
            (await fleet.listCompanyVehicles(c.id)).map((v) => ({
              id: makeId<'FleetVehicleId'>(v.id),
              companyId: makeId<'CompanyId'>(c.id),
              name: v.name,
            })),
          ),
        );
        return perCompany.flat();
      },
    },
    membership: {
      isActiveDriverOfCompany: (driverId, companyId) =>
        fleet.isActiveDriverOfCompany(driverId, companyId),
    },
    driverIdentities: {
      getIdentifier: (driverId) => identity.getDriverIdentifier(driverId),
      getName: (driverId) => identity.getDriverName(driverId),
    },
  });

  const outboxDispatcher = new OutboxDispatcher(
    platformDb,
    overrides.eventHandlers ?? routing.eventHandlers,
    clock,
  );
  outboxDispatcher.start(config.outboxPollIntervalMs);

  const app = buildApp({
    config,
    clock,
    ids,
    accessTokenVerifier: overrides.accessTokenVerifier ?? accessTokenVerifier,
    staffAccessTokenVerifier:
      overrides.staffAccessTokenVerifier ?? lazyStaffVerifier(overrides.tokenSigner ?? tokenSigner),
    // A paused company's staff can read but not change anything (docs/company-account-states-scope.md).
    staffRequestGate: (staffId, method, path) =>
      companies.isStaffRequestRefused(staffId, method, path),
  });
  // Housekeeping on timers, started once the app (and its logger) exists. Both passes are safe to
  // run twice, so a second core instance would do no harm.
  const periodicTasks = new PeriodicTasks(app.log);
  const weatherTask = {
    name: 'fetch-weather-warnings',
    intervalMs: config.weatherPollIntervalMs,
    run: () => weather.refresh(),
  };
  periodicTasks.start({
    name: 'expire-hazards',
    intervalMs: config.hazardExpiryIntervalMs,
    run: async () => {
      const expired = await hazards.expireDueHazards();
      if (expired > 0) app.log.info({ expired }, 'expired hazards');
    },
  });
  // Said at every start while it is on, so it is not left on by mistake (it is a known sign-in code for one account).
  if (config.reviewAccount !== undefined) {
    app.log.warn(
      'REVIEW_ACCOUNT_EMAIL is set: that account signs in with a known code. Remove REVIEW_ACCOUNT_EMAIL and REVIEW_ACCOUNT_CODE once the app store review is over.',
    );
  }
  app.log.info({ enabled: traffic.enabled }, 'live traffic (TomTom)');
  if (weather.enabled) {
    // First fetch now, so warnings are there soon after a restart rather than after one interval.
    void periodicTasks.runOnce(weatherTask);
    periodicTasks.start(weatherTask);
  }
  app.log.info({ enabled: fuelPrices.enabled }, 'fuel prices (GOV.UK Fuel Finder)');
  if (fuelPrices.enabled) {
    // Replaces our whole copy. Safe to run twice in turn, but Fuel Finder allows one request at a time per client, so a second
    // core instance would need this to run on one of them only.
    const fuelTask = {
      name: 'refresh-fuel-prices',
      intervalMs: config.fuelRefreshIntervalMs,
      run: async () => {
        const refreshed = await fuelPrices.refresh();
        if (refreshed.ok) {
          app.log.info(
            {
              stations: refreshed.value.stations,
              prices: refreshed.value.prices,
              // What the clean-up left out and why: tells a price Fuel Finder never sent from one dropped here.
              dropped: refreshed.value.dropped,
            },
            'refreshed fuel prices',
          );
        } else {
          app.log.warn(
            { problem: refreshed.error },
            'fuel prices not refreshed; the last copy stays',
          );
        }
      },
    };
    // First refresh now, so prices are there soon after a restart rather than after one interval.
    void periodicTasks.runOnce(fuelTask);
    periodicTasks.start(fuelTask);
  }
  app.log.info({ enabled: closures.enabled }, 'closures (National Highways)');
  if (closures.enabled) {
    // Replaces our whole copy; safe to run twice in turn. The feed allows 10 requests a minute per key, so a second core instance
    // would still be far inside that.
    const closuresTask = {
      name: 'refresh-closures',
      intervalMs: config.closuresRefreshIntervalMs,
      run: async () => {
        const refreshed = await closures.refresh();
        if (refreshed.ok) {
          app.log.info({ closures: refreshed.value.closures }, 'refreshed closures');
        } else {
          app.log.warn({ problem: refreshed.error }, 'closures not refreshed; the last copy stays');
        }
      },
    };
    // First refresh now, so closures are there soon after a restart rather than after one interval.
    void periodicTasks.runOnce(closuresTask);
    periodicTasks.start(closuresTask);
  }
  periodicTasks.start({
    name: 'prune-job-positions',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      const removed = await jobs.pruneOldPositions(config.jobPositionRetentionDays);
      if (removed > 0) app.log.info({ removed }, 'deleted old job positions');
    },
  });

  periodicTasks.start({
    name: 'prune-proof-photos',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      // Each company chooses how long its delivery photos are kept; the photo goes, the job record stays.
      const removed = await jobs.pruneProofPhotos(await companies.listPhotoRetention());
      if (removed > 0) app.log.info({ removed }, 'deleted old proof-of-delivery photos');
    },
  });

  periodicTasks.start({
    name: 'prune-closed-sos',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      const removed = await sos.pruneClosed(config.jobPositionRetentionDays);
      if (removed > 0) app.log.info({ removed }, 'deleted old closed SOS alerts');
    },
  });

  periodicTasks.start({
    name: 'prune-hours-status',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      // A shared driving-hours status is only the latest; one not updated for 12 hours is deleted.
      const removed = await hours.pruneStaleStatuses();
      if (removed > 0) app.log.info({ removed }, 'deleted stale driving-hours statuses');
    },
  });

  periodicTasks.start({
    name: 'tachograph-reminders',
    intervalMs: 60 * 60 * 1000,
    run: async () => {
      // The people to tell are gathered first, each lookup in its own data scope; the run then works in its own.
      const all = await companies.listCompanyNames();
      const recipients = await Promise.all(
        all.map(async (c) => ({
          id: makeId<'CompanyId'>(c.id),
          name: c.name,
          recipients: (await companies.listFleetContacts(c.id)).map((p) => ({
            staffId: makeId<'StaffId'>(p.staffId),
            name: p.name,
            email: p.email,
            privileges: p.privileges,
          })),
        })),
      );
      const { emailed, pushed, failed } = await tachograph.sendDueReminders(recipients);
      if (emailed > 0 || pushed > 0 || failed > 0) {
        app.log.info({ emailed, pushed, failed }, 'tachograph download reminders');
      }
    },
  });

  periodicTasks.start({
    name: 'prune-tachograph-files',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      // Each company chooses how long its tachograph files are kept, and never for less than 12 months.
      const removed = await tachograph.pruneExpiredFiles();
      if (removed > 0) app.log.info({ removed }, 'deleted old tachograph files');
    },
  });

  periodicTasks.start({
    name: 'prune-checks',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      // Each company chooses how long its walk-round check records are kept; a check with a defect not yet fixed stays.
      const ids = (await companies.listCompanyNames()).map((c) => c.id);
      const removed = await checks.pruneOldChecks(ids);
      if (removed > 0) app.log.info({ removed }, 'deleted old walk-round checks');
    },
  });

  periodicTasks.start({
    name: 'maintenance-reminders',
    intervalMs: 60 * 60 * 1000,
    run: async () => {
      // The people to tell are gathered first, each lookup in its own data scope; the run then works in one scope.
      const all = await companies.listCompanyNames();
      const recipients = await Promise.all(
        all.map(async (c) => ({
          id: makeId<'CompanyId'>(c.id),
          name: c.name,
          recipients: (await companies.listFleetContacts(c.id)).map((p) => ({
            staffId: makeId<'StaffId'>(p.staffId),
            name: p.name,
            email: p.email,
            privileges: p.privileges,
          })),
        })),
      );
      const { sent, failed } = await maintenance.sendDueReminders(recipients);
      if (sent > 0 || failed > 0) {
        app.log.info({ sent, failed }, 'maintenance reminders');
      }
    },
  });

  periodicTasks.start({
    name: 'company-account-rules',
    intervalMs: 60 * 60 * 1000,
    run: async () => {
      // Trial emails, trial to overdue, overdue to paused: does nothing until the owner switches it on in the settings.
      const done = await companies.runAccountRules();
      if (done.moved > 0 || done.emailed > 0 || done.nobodyToWrite > 0 || done.failed > 0) {
        app.log.info(done, 'company account rules');
      }
    },
  });

  // From the 2nd of each month, last month's invoices are drafted once, for the owner to check (nothing is issued or charged). Checked
  // every few hours so a restart on the 2nd cannot skip the month; the run records the month, so it is done once.
  periodicTasks.start({
    name: 'monthly-invoice-drafts',
    intervalMs: 4 * 60 * 60 * 1000,
    run: async () => {
      const done = await billing.draftLastMonth();
      if (done.ran) {
        app.log.info(
          { month: done.month, drafts: done.drafts.length, totalPence: done.totalPence },
          "drafted last month's invoices",
        );
      }
    },
  });

  periodicTasks.start({
    name: 'prune-flow-events',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      const removed = await usage.pruneFlowEvents();
      if (removed > 0) app.log.info({ removed }, 'deleted flow events over 90 days old');
    },
  });

  periodicTasks.start({
    name: 'remind-open-trips',
    intervalMs: 15 * 60 * 1000,
    run: async () => {
      const reminded = await routing.remindOpenTrips();
      if (reminded > 0) app.log.info({ reminded }, 'reminded drivers of trips still running');
    },
  });

  periodicTasks.start({
    name: 'prune-route-plans',
    intervalMs: config.positionSweepIntervalMs,
    run: async () => {
      const ended = await routing.endAbandonedTrips();
      if (ended > 0) app.log.info({ ended }, 'ended trips left running for a day');
      const removed = await routing.pruneOldRoutePlans(config.routeRetentionDays);
      if (removed > 0) app.log.info({ removed }, 'deleted old route plans');
    },
  });

  identity.registerRoutes(app);
  routing.registerRoutes(app);
  hazards.registerRoutes(app);
  feedback.registerRoutes(app);
  congestion.registerRoutes(app);
  companies.registerRoutes(app);
  parking.registerRoutes(app);
  cameras.registerRoutes(app);
  fuelPrices.registerRoutes(app);
  closures.registerRoutes(app);
  fleet.registerRoutes(app);
  jobs.registerRoutes(app);
  places.registerRoutes(app);
  billing.registerRoutes(app);
  payments.registerRoutes(app);
  checks.registerRoutes(app);
  maintenance.registerRoutes(app);
  hours.registerRoutes(app);
  tachograph.registerRoutes(app);
  costing.registerRoutes(app);
  signups.registerRoutes(app);
  sales.registerRoutes(app);
  announcements.registerRoutes(app);
  referrals.registerRoutes(app);
  audit.registerRoutes(app);
  emailAlerts.registerRoutes(app);
  usage.registerRoutes(app);
  weather.registerRoutes(app);
  what3words.registerRoutes(app);
  sos.registerRoutes(app);

  return {
    app,
    async close(): Promise<void> {
      await periodicTasks.stop();
      await outboxDispatcher.stop();
      await app.close();
      await pool.end();
    },
  };
}
