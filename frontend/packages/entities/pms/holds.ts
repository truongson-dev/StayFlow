import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { runAbortable } from '@repo/shared/lib';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

// Source: backend property/adapter/inbound/web/response/PmsResponses.kt (PmsHoldsResponse). Every list is exactly what
// `NativePmsHolds` counts in the PROPERTY_PMS_NATIVE_MONEY_OPEN refusal, with the ids a person needs to open each item.
const money = z.number().int();
const inHouseHoldSchema = z.object({
  rooms: z.array(z.string()),
  /** A walk-in stay has no booking: its reservation is the only record to open. */
  bookingId: z.string().nullable(),
  bookingCode: z.string().nullable(),
  reservationId: z.string(),
  stayCode: z.string().nullable(),
  /** What the guest still owes on the stay; null when no folio is open. */
  due: money.nullable(),
});
const bookingHoldSchema = z.object({ bookingId: z.string(), bookingCode: z.string() });
const depositHoldSchema = z.object({ bookingId: z.string(), bookingCode: z.string(), paid: money });
const balanceHoldSchema = z.object({
  folioId: z.string(),
  bookingId: z.string().nullable(),
  bookingCode: z.string().nullable(),
  reservationId: z.string().nullable(),
  stayCode: z.string().nullable(),
  /** Positive: the guest still owes it. Negative: the hotel still owes the guest. */
  balance: money,
});
const cashShiftHoldSchema = z.object({
  shiftId: z.string(),
  businessDate: z.iso.date(),
  sequence: z.number().int(),
});
const debtHoldSchema = z.object({
  debtId: z.string(),
  code: z.string(),
  kind: z.enum(['AR', 'AP']),
  partyName: z.string(),
  remaining: money,
});
export const pmsHoldsSchema = z.object({
  inHouse: z.array(inHouseHoldSchema),
  awaitingBookings: z.array(bookingHoldSchema),
  deposits: z.array(depositHoldSchema),
  balances: z.array(balanceHoldSchema),
  openCashShift: cashShiftHoldSchema.nullable(),
  debts: z.array(debtHoldSchema),
});
export type PmsHolds = z.infer<typeof pmsHoldsSchema>;
export type PmsInHouseHold = z.infer<typeof inHouseHoldSchema>;
export type PmsBalanceHold = z.infer<typeof balanceHoldSchema>;

/** The record a hold row opens. The app layer maps each kind to its own screen. */
export type PmsHoldTarget =
  | { kind: 'booking'; id: string }
  | { kind: 'reservation'; id: string }
  | { kind: 'debt'; id: string }
  | { kind: 'cash-shift'; id: string };

/** An in-house stay opens its booking; a walk-in stay has none, so it opens the reservation. */
export const inHouseHoldTarget = (hold: PmsInHouseHold): PmsHoldTarget =>
  hold.bookingId ? { kind: 'booking', id: hold.bookingId } : { kind: 'reservation', id: hold.reservationId };

/** A folio balance opens its booking, else its reservation; a folio tied to neither has no screen to open. */
export function balanceHoldTarget(hold: PmsBalanceHold): PmsHoldTarget | null {
  if (hold.bookingId) return { kind: 'booking', id: hold.bookingId };
  if (hold.reservationId) return { kind: 'reservation', id: hold.reservationId };
  return null;
}

export const pmsHoldCount = (holds: PmsHolds) =>
  holds.inHouse.length +
  holds.awaitingBookings.length +
  holds.deposits.length +
  holds.balances.length +
  (holds.openCashShift ? 1 : 0) +
  holds.debts.length;

/** A read that never answers must not leave the Owner waiting on a switch that can only be refused. */
const HOLDS_DEADLINE_MS = 15000;

export const pmsHoldsKeys = {
  list: (sessionScope: string, accommodationId: string) => ['pms', sessionScope, accommodationId, 'holds'] as const,
};

/** Always read live: the answer decides whether the switch may go on, so a cached copy is never trusted. */
export function pmsHoldsQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: pmsHoldsKeys.list(sessionScope, accommodationId),
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await runAbortable(
          (deadline) =>
            client.request(
              `/api/property/accommodations/${encodeURIComponent(accommodationId)}/pms-profile/holds`,
              pmsHoldsSchema,
              { cache: 'no-store', signal: deadline },
            ),
          { signal, timeoutMs: HOLDS_DEADLINE_MS },
        ),
      ),
  });
}
