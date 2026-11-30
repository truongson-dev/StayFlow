import type { Reservation } from '@repo/entities/reservation';

export function isRegistrationWindowValid(startsAt: string, expiresAt: string, now: number) {
  const start = Date.parse(startsAt);
  const end = Date.parse(expiresAt);
  return Number.isFinite(start) && Number.isFinite(end) && end > start && end > now;
}

export interface RegistrationRoomContext {
  active: boolean;
  statusCode?: string;
  statusRequired: boolean;
  statusFailed?: boolean;
  stay?: Reservation;
}

/** Shared decision for the room card and registration dock; backend remains authoritative. */
export function registrationRoomState(context: RegistrationRoomContext, now: number) {
  const end = context.stay ? Date.parse(context.stay.expiresAt) : 0;
  const start = context.stay?.startsAt ? Date.parse(context.stay.startsAt) : 0;
  const scheduled = start > now && end > start;
  const occupied = context.statusCode === 'OCCUPIED' || (end > now && start <= now);
  const selectable =
    context.active &&
    context.statusCode !== 'MAINTENANCE' &&
    !(context.statusRequired && (!context.statusCode || context.statusFailed));
  return {
    occupied,
    scheduled,
    selectable,
    canRegister: selectable && !occupied && !scheduled,
    showStay: Boolean(context.stay) && (occupied || scheduled),
  };
}
