import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import type { CheckoutState } from './booking.schema';

/** One room's part of a late check-out surcharge; [amount] is null without `billing.folio.read` (I9). */
export interface LateSurchargeRoomDue {
  bookingRoomId: string;
  roomCode: string | null;
  amount: number | null;
}

/**
 * A late check-out surcharge the desk applies or waives; [amount] is null without `billing.folio.read` (I9). [rooms] is
 * the per-room breakdown of a group leaving together (every room owes its own), empty when not known.
 */
export interface LateSurchargeDue {
  amount: number | null;
  rooms: LateSurchargeRoomDue[];
}

/**
 * The late check-out surcharge of a checkout state that waits for the desk's decision: owed and not auto-applied by
 * `stay.surcharge`. An auto-applied or zero surcharge needs no decision. The breakdown keeps the rooms that owe one.
 */
export function lateSurchargeDue(quote: CheckoutState['lateSurcharge']): LateSurchargeDue | null {
  if (!quote || quote.autoApplyToFolio) return null;
  if (quote.amount !== null && quote.amount <= 0) return null;
  const rooms = (quote.rooms ?? [])
    .filter((room) => room.amount === null || room.amount > 0)
    .map((room) => ({ bookingRoomId: room.bookingRoomId, roomCode: room.roomCode ?? null, amount: room.amount }));
  return { amount: quote.amount, rooms };
}

/**
 * 409 `BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED`: the booking checkout charges, or one room leaving alone (B74), owe a
 * late surcharge nobody decided on; resend with `applyLateSurcharge`. `params.amount` is the rooms' total, so the
 * breakdown comes from the checkout state [quote], kept only while it still adds up to that total. Any other error is
 * null.
 */
export function lateSurchargeAsked(error: unknown, quote?: CheckoutState['lateSurcharge']): LateSurchargeDue | null {
  if (apiErrorCode(error) !== 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED') return null;
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return null;
  const param = error.error.params?.amount;
  const amount = typeof param === 'number' ? param : null;
  const quoted = lateSurchargeDue(quote ?? null);
  return { amount, rooms: quoted && quoted.amount === amount ? quoted.rooms : [] };
}
