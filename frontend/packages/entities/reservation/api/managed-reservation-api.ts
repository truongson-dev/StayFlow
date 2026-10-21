import { z } from 'zod';
import type { HttpClient } from '@repo/shared/api';
import { managedReservationSchema, managedReservationsSchema } from '../model/managed-reservation.schema';
import {
  reservationCheckoutPreviewSchema,
  reservationCheckoutChatSchema,
  reservationCheckoutProgressSchema,
} from '../model/reservation-checkout.schema';
import { reservationOperationalContextSchema } from '../model/reservation-operational-context.schema';

export interface ManagedReservationsInput {
  inHouse?: boolean;
  checkoutPending?: boolean;
  offset?: number;
  limit?: number;
}
export type ManagedReservationCollectionInput = Pick<ManagedReservationsInput, 'inHouse' | 'checkoutPending'>;
export const reservationPath = (accommodationId: string, path = '') =>
  `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations${path}`;
export const managedReservationsInputSchema = z.object({
  inHouse: z.boolean().default(true),
  checkoutPending: z.boolean().default(false),
  offset: z.number().int().safe().nonnegative().default(0),
  limit: z.number().int().min(1).max(500).default(100),
});
export const managedReservationsInput = (input: ManagedReservationsInput = {}) =>
  managedReservationsInputSchema.parse(input);
const optionalProgress = reservationCheckoutProgressSchema.optional().transform((value) => value ?? null);
const optionalChat = reservationCheckoutChatSchema.optional().transform((value) => value ?? null);
export function createManagedReservationApi(client: HttpClient) {
  return {
    context: (accommodationId: string, signal?: AbortSignal) =>
      client.request(reservationPath(accommodationId, '/context'), reservationOperationalContextSchema, {
        signal,
        cache: 'no-store',
      }),
    list: (accommodationId: string, input: ManagedReservationsInput = {}, signal?: AbortSignal) =>
      client.request(reservationPath(accommodationId, '/managed'), managedReservationsSchema, {
        query: managedReservationsInput(input),
        signal,
        cache: 'no-store',
      }),
    detail: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(
        reservationPath(accommodationId, `/${encodeURIComponent(reservationId)}/management`),
        managedReservationSchema,
        { signal, cache: 'no-store' },
      ),
    checkout: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(
        reservationPath(accommodationId, `/${encodeURIComponent(reservationId)}/checkout`),
        optionalProgress,
        { signal, cache: 'no-store' },
      ),
    checkoutPreview: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(
        reservationPath(accommodationId, `/${encodeURIComponent(reservationId)}/checkout/preview`),
        reservationCheckoutPreviewSchema,
        { signal, cache: 'no-store' },
      ),
    checkoutChat: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(
        reservationPath(accommodationId, `/${encodeURIComponent(reservationId)}/checkout-chat`),
        optionalChat,
        { signal, cache: 'no-store' },
      ),
  };
}
