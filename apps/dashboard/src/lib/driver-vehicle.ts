import type { DriverLinkDto, FleetVehicleDto } from '@wagonwise/contracts/fleet';

/** The longest a temporary cover may run, as core allows it (`MAX_COVER_DAYS`): a repair or a hire, not a permanent change. */
export const MAX_COVER_DAYS = 120;

const DAY_MS = 86_400_000;

/** Today's date in the UK (`YYYY-MM-DD`), the day a cover runs to the end of. */
export function ukToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
}

/** The last day a cover may be set to end on. */
export function lastCoverDay(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) + MAX_COVER_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

const dayText = (isoDate: string): string =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** A vehicle as a person picks it: its name, and its registration when it has one. */
export function vehicleName(vehicles: readonly FleetVehicleDto[], id: string | undefined): string {
  if (id === undefined) return '';
  const v = vehicles.find((x) => x.id === id);
  if (v === undefined) return 'A vehicle that is no longer in the fleet';
  return v.registration === undefined ? v.name : `${v.name} (${v.registration})`;
}

export interface VehicleSummary {
  /** The regular vehicle, or `undefined` when none is given. */
  readonly regular: string | undefined;
  /** The cover and when it ends, while it lasts. A cover whose last day has passed is not shown: the regular one is back. */
  readonly cover: string | undefined;
}

/** What the Drivers table says about a driver's vehicles. */
export function vehicleSummary(
  link: Pick<DriverLinkDto, 'usualVehicleId' | 'coverVehicleId' | 'coverUntil'>,
  vehicles: readonly FleetVehicleDto[],
  today: string,
): VehicleSummary {
  const covering =
    link.coverVehicleId !== undefined && link.coverUntil !== undefined && link.coverUntil >= today;
  return {
    regular:
      link.usualVehicleId === undefined ? undefined : vehicleName(vehicles, link.usualVehicleId),
    cover: covering
      ? `${vehicleName(vehicles, link.coverVehicleId)} until ${dayText(link.coverUntil as string)}`
      : undefined,
  };
}

/**
 * What the table says for a driver with no regular vehicle. A firm with one vehicle needs none given (every driver there is in it), but
 * a firm with several has a driver who cannot do a daily check without a job until they are given one, and a column of "None given"
 * must not hide that.
 */
export function noRegularVehicle(vehicleCount: number): { text: string; warning: boolean } {
  if (vehicleCount === 1) return { text: 'Your only vehicle (nothing to set)', warning: false };
  if (vehicleCount === 0) return { text: 'No vehicles yet', warning: false };
  return { text: 'None given: no daily check without a job', warning: true };
}

/** Why a cover form cannot be saved yet, or nothing when it can. */
export function coverProblem(
  coverVehicleId: string,
  coverUntil: string,
  today: string,
): string | undefined {
  if (coverVehicleId === '') return undefined;
  if (coverUntil === '') return 'Choose the last day of the cover.';
  if (coverUntil < today) return 'The last day of the cover cannot be in the past.';
  if (coverUntil > lastCoverDay(today)) {
    return `A cover can run for at most ${MAX_COVER_DAYS} days. Change the regular vehicle for anything longer.`;
  }
  return undefined;
}
