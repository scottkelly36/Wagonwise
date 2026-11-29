import type { Id } from '../../../shared/brand.js';
import { err, ok, type Result, type TaggedError } from '../../../shared/result.js';
import type { CompanyId, FleetVehicleId, StaffId } from './vehicle.js';

export type DriverLinkId = Id<'DriverLinkId'>;
// fleet owns its own DriverId, same brand name as identity's (decision 46), so a value either side
// produces is usable here via makeId() with no import across the module boundary.
export type DriverId = Id<'DriverId'>;

/**
 * A driver's membership of a company (design doc §3's `FleetDriver`). A driver keeps one identity
 * and can have links to several companies. Two ways in, and the company always has the final say:
 *
 * - the company invites by identifier (phone or email) -> `invited`, the driver accepts;
 * - the driver asks with the company's code -> `requested`, the company approves.
 */
export type DriverLinkStatus = 'invited' | 'requested' | 'active' | 'declined' | 'left';

export interface DriverLink {
  readonly id: DriverLinkId;
  readonly companyId: CompanyId;
  /** Set for a request, and once an invitation is accepted. An invitation is made for an
   *  identifier, not a driver, so the dashboard can't be used to find out who has an account. */
  readonly driverId?: DriverId | undefined;
  /** Set on an invitation; the person who signs in with it sees the invitation. */
  readonly invitedIdentifier?: string | undefined;
  readonly status: DriverLinkStatus;
  /** What the company calls this driver, so its staff can tell drivers apart. Optional; the portal shows it ahead of
   *  the driver's own name. */
  readonly label?: string | undefined;
  readonly createdAt: Date;
  /** When it last moved to a settled status (active, declined or left). */
  readonly decidedAt?: Date | undefined;
  /** The vehicle the company has given this driver as their regular one. A driver with no job checks this one. */
  readonly usualVehicleId?: FleetVehicleId | undefined;
  /** A temporary replacement (a spare, or a hire while theirs is fixed) and its last day (`YYYY-MM-DD`, UK). While it lasts it
   *  stands in for the regular vehicle. */
  readonly coverVehicleId?: FleetVehicleId | undefined;
  readonly coverUntil?: string | undefined;
  /** Who set the vehicles last, and when. */
  readonly vehicleSetBy?: StaffId | undefined;
  readonly vehicleSetAt?: Date | undefined;
}

/** The vehicle a driver takes out when they have no job: the cover while it lasts (`today` is a UK day, `YYYY-MM-DD`), else the
 *  regular one. */
export function effectiveVehicle(link: DriverLink, today: string): FleetVehicleId | undefined {
  if (
    link.coverVehicleId !== undefined &&
    link.coverUntil !== undefined &&
    link.coverUntil >= today
  ) {
    return link.coverVehicleId;
  }
  return link.usualVehicleId;
}

export interface InvalidCover extends TaggedError<'InvalidCover'> {
  readonly reason: 'not_a_date' | 'in_the_past' | 'too_far_ahead';
}

/** The longest a cover may run. It is for a repair or a hire, not a permanent change, which is the regular vehicle's job. */
export const MAX_COVER_DAYS = 120;

/** A cover's last day: a real day, not yet past, and not further off than `MAX_COVER_DAYS`. */
export function validateCoverEnd(until: string, today: string): Result<string, InvalidCover> {
  const at = Date.parse(`${until}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
    Number.isNaN(at) ||
    new Date(at).toISOString().slice(0, 10) !== until
  ) {
    return err({ tag: 'InvalidCover', reason: 'not_a_date' });
  }
  if (until < today) return err({ tag: 'InvalidCover', reason: 'in_the_past' });
  const days = (at - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_COVER_DAYS) return err({ tag: 'InvalidCover', reason: 'too_far_ahead' });
  return ok(until);
}

/** The statuses that count as a live link: one per company and driver (a partial unique index
 *  backs this in the database). Declined and left rows stay as history. */
export const LIVE_STATUSES: readonly DriverLinkStatus[] = ['invited', 'requested', 'active'];

export interface InvalidIdentifier extends TaggedError<'InvalidIdentifier'> {
  readonly reason: 'not_email_or_phone';
}

export interface InvalidLabel extends TaggedError<'InvalidLabel'> {
  readonly reason: 'too_long';
}

export const MAX_LABEL_LENGTH = 60;

/** Tidies a typed label: trimmed, runs of spaces made one. Empty clears it. Too long is refused, not cut off. */
export function normalizeLabel(raw: string): Result<string | undefined, InvalidLabel> {
  const label = raw.trim().replace(/\s+/g, ' ');
  if (label.length > MAX_LABEL_LENGTH) return err({ tag: 'InvalidLabel', reason: 'too_long' });
  return ok(label === '' ? undefined : label);
}

export function withLabel(link: DriverLink, label: string | undefined): DriverLink {
  return { ...link, label };
}

export interface InvalidLinkTransition extends TaggedError<'InvalidLinkTransition'> {
  readonly from: DriverLinkStatus;
  readonly to: DriverLinkStatus;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?\d{8,15}$/;
// A UK number as people write it: 07700900123, +447700900123, 447700900123, 00447700900123, +44 (0)7700 900123.
const UK_NATIONAL_RE = /^0([1-9]\d{8,9})$/;
const UK_INTERNATIONAL_RE = /^(?:\+?44|0044)0?([1-9]\d{8,9})$/;

/**
 * The same rules as identity's `normalizeIdentifier` (emails lowercased; phone numbers stripped of
 * spaces, hyphens and brackets; a UK number always written +44…, however it was typed, so a firm that invites a
 * driver by 07… and a driver who signs in with +44… meet), declared again here because a module can't import another's
 * domain (AGENTS.md rule 6). They must agree: an invitation is matched to a driver by comparing
 * this value with the one identity stored when they signed up.
 */
export function normalizeIdentifier(raw: string): Result<string, InvalidIdentifier> {
  const trimmed = raw.trim();
  if (EMAIL_RE.test(trimmed)) return ok(trimmed.toLowerCase());
  const digitsOnly = trimmed.replace(/[\s\-()]/g, '');
  if (PHONE_RE.test(digitsOnly)) {
    const uk = (UK_NATIONAL_RE.exec(digitsOnly) ?? UK_INTERNATIONAL_RE.exec(digitsOnly))?.[1];
    return ok(uk === undefined ? digitsOnly : `+44${uk}`);
  }
  return err({ tag: 'InvalidIdentifier', reason: 'not_email_or_phone' });
}

function settle(
  link: DriverLink,
  from: readonly DriverLinkStatus[],
  to: DriverLinkStatus,
  at: Date,
  extra: Partial<DriverLink> = {},
): Result<DriverLink, InvalidLinkTransition> {
  if (!from.includes(link.status)) {
    return err({ tag: 'InvalidLinkTransition', from: link.status, to });
  }
  return ok({ ...link, ...extra, status: to, decidedAt: at });
}

/** The company invites someone by phone or email. */
export function inviteDriver(
  id: DriverLinkId,
  companyId: CompanyId,
  identifier: string,
  at: Date,
): Result<DriverLink, InvalidIdentifier> {
  const normalised = normalizeIdentifier(identifier);
  if (!normalised.ok) return normalised;
  return ok({
    id,
    companyId,
    invitedIdentifier: normalised.value,
    status: 'invited',
    createdAt: at,
  });
}

/** A driver asks to join with the company's code. Nothing is granted until the company approves. */
export function requestToJoin(
  id: DriverLinkId,
  companyId: CompanyId,
  driverId: DriverId,
  at: Date,
): DriverLink {
  return { id, companyId, driverId, status: 'requested', createdAt: at };
}

/** The driver accepts an invitation made to them. */
export function acceptInvitation(
  link: DriverLink,
  driverId: DriverId,
  at: Date,
): Result<DriverLink, InvalidLinkTransition> {
  return settle(link, ['invited'], 'active', at, { driverId });
}

/** The company approves a driver's request. */
export function approveRequest(
  link: DriverLink,
  at: Date,
): Result<DriverLink, InvalidLinkTransition> {
  return settle(link, ['requested'], 'active', at);
}

/** Turns down an invitation or a request, from either side (the driver declining or withdrawing,
 *  the company rejecting or cancelling). */
export function decline(link: DriverLink, at: Date): Result<DriverLink, InvalidLinkTransition> {
  return settle(link, ['invited', 'requested'], 'declined', at);
}

/** Ends an active link: the driver leaving, or the company removing them. */
export function leave(link: DriverLink, at: Date): Result<DriverLink, InvalidLinkTransition> {
  return settle(link, ['active'], 'left', at);
}
