import type { TaggedError } from '../../../shared/result.js';

export type FleetVehicleNotFound = TaggedError<'FleetVehicleNotFound'>;

/** The caller may see this company's fleet but not change it (`authorization.ts`). */
export type Forbidden = TaggedError<'Forbidden'>;

/** Unknown id, or a link the actor can't see: the same answer, so ids can't be probed. */
export type LinkNotFound = TaggedError<'LinkNotFound'>;

/** Malformed or unknown company code: one answer for both, so codes can't be guessed apart. */
export type InvalidCode = TaggedError<'InvalidCode'>;

/** The driver already has a live link (invited, requested or active) with that company. */
export type AlreadyLinked = TaggedError<'AlreadyLinked'>;

/** Too many wrong codes in a row: try again later. */
export type TooManyAttempts = TaggedError<'TooManyAttempts'>;

/** That phone or email already has a pending invitation from this company. */
export type AlreadyInvited = TaggedError<'AlreadyInvited'>;

/** The company already has as many vehicles as its plan covers. WagonWise raises the capacity (billing). */
export interface CapacityReached extends TaggedError<'CapacityReached'> {
  readonly capacity: number;
}

/** Another vehicle in this company already has that registration number. */
export type RegistrationTaken = TaggedError<'RegistrationTaken'>;

/** Only an active driver can be given a vehicle: an invitation or a request has no driver yet, and a driver who left has none. */
export type LinkNotActive = TaggedError<'LinkNotActive'>;
