import type { FastifyInstance } from 'fastify';
import { PostgresDriverLinkEraser } from './infrastructure/postgres-driver-link-eraser.js';
import { makeId } from '../../shared/brand.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { DataScopes } from '../../shared/ports/data-scope.js';
import type { IdGenerator } from '../../shared/ports/id-generator.js';
import type { CallerDirectory } from './application/ports/caller-directory.js';
import type {
  CompanyNameDirectory,
  DriverIdentityDirectory,
} from './application/ports/directories.js';
import type { VehicleCapacity } from './application/ports/vehicle-capacity.js';
import type { UntypedDb } from './infrastructure/db.js';
import type { Dimensions as VehicleDimensions } from './domain/vehicle.js';
import { SlidingWindowAttemptLimiter } from './application/sliding-window-attempt-limiter.js';
import { CryptoCompanyCodeGenerator } from './infrastructure/crypto-company-code-generator.js';
import { PostgresCompanyCodeRepository } from './infrastructure/postgres-company-code-repository.js';
import { PostgresDriverLinkRepository } from './infrastructure/postgres-driver-link-repository.js';
import { PostgresFleetVehicleRepository } from './infrastructure/postgres-fleet-vehicle-repository.js';
import { registerFleetDriverRoutes } from './interface/driver-routes.js';
import { registerFleetRoutes, type FleetRouteDeps } from './interface/routes.js';

// Re-exported so composition/ can type its overrides without reaching past this facade into
// application/ or infrastructure/ directly (modules-reachable-only-through-api, decision 29).
export type { UntypedDb } from './infrastructure/db.js';
export type {
  CompanyNameDirectory,
  DriverIdentityDirectory,
} from './application/ports/directories.js';
export type { Caller, CallerDirectory } from './application/ports/caller-directory.js';
export type { VehicleCapacity } from './application/ports/vehicle-capacity.js';

/** A vehicle's measurements as `fleet` records them (metres and tonnes). */
export type { Dimensions as VehicleDimensions } from './domain/vehicle.js';

export interface FleetModuleDeps {
  readonly db: UntypedDb;
  readonly ids: IdGenerator;
  /** Row-Level Security scope per request (P2-M1.7). */
  readonly dataScopes: DataScopes;
  /** Who's calling (P2-M1.12c: a signed-in staff account). Supplied by composition over
   *  `companies`' `getStaffCaller`; fleet never imports `companies` (AGENTS.md rule 7). */
  readonly callers: CallerDirectory;
  readonly clock: Clock;
  /** For driver links (P2-M2): who a driver is, and company names, in fleet's own terms. */
  readonly driverIdentities: DriverIdentityDirectory;
  readonly companyNames: CompanyNameDirectory;
  /** How many vehicles each company's plan covers. Supplied by composition over `billing`. */
  readonly vehicleCapacity: VehicleCapacity;
}

export interface FleetModule {
  registerRoutes(app: FastifyInstance): void;
  /** The company a vehicle belongs to, or null. For `jobs' vehicle directory, supplied by
   *  composition (AGENTS.md rule 7). */
  getVehicleCompanyId(vehicleId: string): Promise<string | null>;
  /** A company's vehicles with their registration numbers, for maintenance's overview. Supplied by composition. */
  listCompanyVehicles(companyId: string): Promise<
    readonly {
      readonly id: string;
      readonly name: string;
      readonly registration: string | undefined;
    }[]
  >;
  /** One vehicle's company, name and registration, or null. For maintenance. Supplied by composition. */
  getVehicleSummary(vehicleId: string): Promise<{
    readonly id: string;
    readonly companyId: string;
    readonly name: string;
    readonly registration: string | undefined;
  } | null>;
  /** How many vehicles the company has. For billing's "4 of 5 vehicles used", supplied by composition. */
  countVehicles(companyId: string): Promise<number>;
  /** A vehicle's measurements, or null. For `jobs` ETA (P2-M6.4): a job is routed for the company
   *  vehicle it is assigned to, not a driver's personal profile. Supplied by composition. */
  getVehicleDimensions(vehicleId: string): Promise<VehicleDimensions | null>;
  /** A vehicle's name and measurements, or null. For navigating a job: the driver is given a routing
   *  profile named after the company's lorry. Supplied by composition. */
  getVehicle(
    vehicleId: string,
  ): Promise<{ readonly name: string; readonly dimensions: VehicleDimensions } | null>;
  /** Whether the driver has an active link with the company (P2-M2.8). For `jobs`' driver
   *  directory, supplied by composition — replaces identity's old single `drivers.company_id`. */
  isActiveDriverOfCompany(driverId: string, companyId: string): Promise<boolean>;
  /** The companies the driver is an active member of, with their names. For `hours`, supplied by composition. Reads
   *  in the driver's own data scope, so call it inside the driver's request. */
  activeDriverIdsOfCompany(companyId: string): Promise<string[]>;
  activeCompaniesOfDriver(
    driverId: string,
    identifier: string,
  ): Promise<{ readonly id: string; readonly name: string }[]>;
  /** Removes a deleted driver from fleet: their unanswered invitations are deleted, their own links
   *  lose the identifier and end. For account deletion, supplied to `identity` by composition. Safe
   *  to run twice. */
  eraseDriverData(driverId: string, identifier: string): Promise<void>;
}

/**
 * `fleet`'s only public surface (AGENTS.md rule 6). Everything under `domain/`, `application/`,
 * `infrastructure/` and `interface/` is reachable only through here — same pattern as every other
 * module. Phase 2 tech design doc's first slice (docs/progress.md): just company-owned vehicles,
 * scoped by the staff member's company and `manage_fleet` privilege. Dispatch/Jobs/live map
 * aren't built yet — nothing outside `fleet` needs to know a `FleetVehicle` exists yet either.
 */
export function createFleetModule(deps: FleetModuleDeps): FleetModule {
  const repo = new PostgresFleetVehicleRepository(deps.db);
  const links = new PostgresDriverLinkRepository(deps.db);
  const codes = new PostgresCompanyCodeRepository(deps.db);
  const limiter = new SlidingWindowAttemptLimiter(deps.clock);
  const codeGenerator = new CryptoCompanyCodeGenerator();

  const routeDeps: FleetRouteDeps = {
    createFleetVehicle: { repo, ids: deps.ids, capacity: deps.vehicleCapacity },
    updateFleetVehicle: { repo },
    deleteFleetVehicle: { repo },
    listFleetVehicles: { repo },
    inviteDriver: { links, ids: deps.ids, clock: deps.clock },
    listDriverLinks: { links },
    settleDriverLink: { links, ids: deps.ids, clock: deps.clock },
    setDriverLinkLabel: { links },
    assignDriverVehicle: { links, vehicles: repo, clock: deps.clock },
    companyCode: { codes, generator: codeGenerator, clock: deps.clock },
    driverIdentities: deps.driverIdentities,
    callerDirectory: deps.callers,
    dataScopes: deps.dataScopes,
  };

  const linkEraser = new PostgresDriverLinkEraser(deps.db);

  return {
    eraseDriverData(driverId: string, identifier: string): Promise<void> {
      return deps.dataScopes.run({ kind: 'platform' }, () =>
        linkEraser.erase(driverId, identifier, deps.clock.now()),
      );
    },
    registerRoutes(app: FastifyInstance): void {
      registerFleetRoutes(app, routeDeps);
      registerFleetDriverRoutes(app, {
        links,
        joinWithCode: { links, codes, ids: deps.ids, clock: deps.clock, limiter },
        respond: { links, ids: deps.ids, clock: deps.clock },
        settle: { links, ids: deps.ids, clock: deps.clock },
        identities: deps.driverIdentities,
        companyNames: deps.companyNames,
        dataScopes: deps.dataScopes,
      });
    },
    async listCompanyVehicles(companyId: string) {
      const all = await repo.listForCompany(makeId<'CompanyId'>(companyId));
      return all.map((v) => ({ id: v.id, name: v.name, registration: v.registration }));
    },
    async getVehicleSummary(vehicleId: string) {
      const v = await repo.findById(makeId<'FleetVehicleId'>(vehicleId));
      return v
        ? {
            id: v.id,
            companyId: v.companyId,
            name: v.name,
            registration: v.registration,
          }
        : null;
    },
    async countVehicles(companyId: string): Promise<number> {
      return (await repo.listForCompany(makeId<'CompanyId'>(companyId))).length;
    },
    async getVehicleCompanyId(vehicleId: string): Promise<string | null> {
      const vehicle = await repo.findById(makeId<'FleetVehicleId'>(vehicleId));
      return vehicle?.companyId ?? null;
    },
    async getVehicleDimensions(vehicleId: string): Promise<VehicleDimensions | null> {
      const vehicle = await repo.findById(makeId<'FleetVehicleId'>(vehicleId));
      return vehicle?.dimensions ?? null;
    },
    async getVehicle(
      vehicleId: string,
    ): Promise<{ readonly name: string; readonly dimensions: VehicleDimensions } | null> {
      const vehicle = await repo.findById(makeId<'FleetVehicleId'>(vehicleId));
      return vehicle === null ? null : { name: vehicle.name, dimensions: vehicle.dimensions };
    },
    isActiveDriverOfCompany(driverId: string, companyId: string): Promise<boolean> {
      return links.isActive(makeId<'CompanyId'>(companyId), makeId<'DriverId'>(driverId));
    },
    async activeDriverIdsOfCompany(companyId: string): Promise<string[]> {
      const all = await links.listForCompany(makeId<'CompanyId'>(companyId));
      return all.flatMap((l) =>
        l.status === 'active' && l.driverId !== undefined ? [l.driverId] : [],
      );
    },
    async activeCompaniesOfDriver(driverId: string, identifier: string) {
      const mine = await links.listForDriver(makeId<'DriverId'>(driverId), identifier);
      const active = mine.filter((l) => l.status === 'active');
      const names = await deps.companyNames.namesFor(active.map((l) => l.companyId));
      return active.map((l) => ({
        id: l.companyId,
        name: names.get(l.companyId) ?? 'Your company',
      }));
    },
  };
}
