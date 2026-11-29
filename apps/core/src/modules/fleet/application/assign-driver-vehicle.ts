import type { Clock } from '../../../shared/ports/clock.js';
import { err, ok, type Result } from '../../../shared/result.js';
import {
  validateCoverEnd,
  type DriverLink,
  type DriverLinkId,
  type InvalidCover,
} from '../domain/driver-link.js';
import type { FleetVehicleId, StaffId } from '../domain/vehicle.js';
import { canManageFleet, canViewFleet } from './authorization.js';
import type { FleetVehicleNotFound, Forbidden, LinkNotActive, LinkNotFound } from './errors.js';
import type { Caller } from './ports/caller-directory.js';
import type { DriverLinkRepository } from './ports/driver-link-repository.js';
import type { FleetVehicleRepository } from './ports/fleet-vehicle-repository.js';

export interface AssignDriverVehicleDeps {
  readonly links: Pick<DriverLinkRepository, 'findById' | 'save'>;
  readonly vehicles: Pick<FleetVehicleRepository, 'findById'>;
  readonly clock: Clock;
}

export type AssignDriverVehicleError =
  FleetVehicleNotFound | Forbidden | InvalidCover | LinkNotActive | LinkNotFound;

export interface AssignDriverVehicleInput {
  readonly caller: Caller;
  readonly staffId: StaffId;
  readonly linkId: DriverLinkId;
  /** The regular vehicle, or `null` for none. */
  readonly usualVehicleId: FleetVehicleId | null;
  /** A temporary replacement and its last day, or `null` for none. */
  readonly cover: { readonly vehicleId: FleetVehicleId; readonly until: string } | null;
}

/** The UK day (`YYYY-MM-DD`) the clock is in: a cover runs to the end of its last day there. */
export const ukToday = (now: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);

/**
 * The company gives an active driver a regular vehicle and, for a while, a replacement: the vehicle they take out when they have no
 * job. Both are set together (so a form saves what it shows), either may be cleared, and both must be the company's own vehicles.
 * Needs `manage_fleet`; a link in a company the caller cannot see is "not found", as for the label.
 */
export async function assignDriverVehicle(
  deps: AssignDriverVehicleDeps,
  input: AssignDriverVehicleInput,
): Promise<Result<DriverLink, AssignDriverVehicleError>> {
  const link = await deps.links.findById(input.linkId);
  if (link === null || !canViewFleet(input.caller, link.companyId)) {
    return err({ tag: 'LinkNotFound' });
  }
  if (!canManageFleet(input.caller, link.companyId)) return err({ tag: 'Forbidden' });
  if (link.status !== 'active') return err({ tag: 'LinkNotActive' });

  const now = deps.clock.now();
  let cover: { vehicleId: FleetVehicleId; until: string } | undefined;
  if (input.cover !== null) {
    const until = validateCoverEnd(input.cover.until, ukToday(now));
    if (!until.ok) return until;
    cover = { vehicleId: input.cover.vehicleId, until: until.value };
  }
  for (const id of [input.usualVehicleId, cover?.vehicleId]) {
    if (id === null || id === undefined) continue;
    const vehicle = await deps.vehicles.findById(id);
    if (vehicle === null || vehicle.companyId !== link.companyId) {
      return err({ tag: 'FleetVehicleNotFound' });
    }
  }

  const saved: DriverLink = {
    ...link,
    usualVehicleId: input.usualVehicleId ?? undefined,
    coverVehicleId: cover?.vehicleId,
    coverUntil: cover?.until,
    vehicleSetBy: input.staffId,
    vehicleSetAt: now,
  };
  await deps.links.save(saved);
  return ok(saved);
}
