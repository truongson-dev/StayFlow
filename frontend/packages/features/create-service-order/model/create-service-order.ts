import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  orderPaymentMethodSchema,
  serviceOrderKeys,
  serviceOrderPath,
  serviceOrderSchema,
  serviceOrderTypeSchema,
} from '@repo/entities/service-order';
import { inventoryKeys, type CatalogItem } from '@repo/entities/inventory';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { reservationKeys } from '@repo/entities/reservation';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { reportKeys } from '@repo/entities/report';

// Source: backend inventory CreateServiceOrderRequest (InventoryRequests.kt), CreateServiceOrderService,
// ServiceOrder.place / settlementMethod and InventoryTextLimits / InventoryLimits.
/** What the order form composes: its goods and its optional texts. */
export const serviceOrderContentSchema = z.strictObject({
  customerName: z.string().trim().max(160).optional(),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(z.strictObject({ itemId: z.string().min(1), qty: z.number().int().min(1) }))
    .min(1)
    .max(100),
});
const orderFields = {
  type: serviceOrderTypeSchema,
  ...serviceOrderContentSchema.shape,
  /**
   * Served at once: stock leaves now and the folio is charged (booking) or the payment is taken (walk-in). The
   * backend then requires [idempotencyKey], made once per user intent and reused on its retries (V3).
   */
  serveNow: z.boolean(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
};
export const createServiceOrderInputSchema = z
  .discriminatedUnion('charge', [
    /** Charged to the folio of an in-house booking; the backend refuses a payment method here. */
    z.strictObject({ charge: z.literal('BOOKING'), bookingId: z.string().min(1), ...orderFields }),
    /** Native hotel stay: Booking is optional provenance, never a requirement for charging its Folio. */
    z.strictObject({
      charge: z.literal('RESERVATION'),
      reservationId: z.string().min(1),
      bookingId: z.string().min(1).optional(),
      ...orderFields,
    }),
    /** Walk-in guest: paid when served, so serving at once needs the payment method. */
    z.strictObject({
      charge: z.literal('WALK_IN'),
      paymentMethod: orderPaymentMethodSchema.optional(),
      ...orderFields,
    }),
  ])
  .superRefine((input, context) => {
    if (input.serveNow && !input.idempotencyKey)
      context.addIssue({ code: 'custom', path: ['idempotencyKey'], message: 'Required when served at once' });
    if (input.charge === 'WALK_IN' && input.serveNow && !input.paymentMethod)
      context.addIssue({ code: 'custom', path: ['paymentMethod'], message: 'A walk-in order is paid when served' });
  });
export type CreateServiceOrderInput = z.input<typeof createServiceOrderInputSchema>;

/** The request body and headers the backend receives; blank optional text is left out. */
export function createServiceOrderRequest(input: CreateServiceOrderInput) {
  const parsed = createServiceOrderInputSchema.parse(input);
  const { charge, idempotencyKey, customerName, note, ...rest } = parsed;
  const json = {
    ...rest,
    ...(customerName ? { customerName } : {}),
    ...(note ? { note } : {}),
  };
  return {
    charge,
    bookingId: parsed.charge === 'WALK_IN' ? null : (parsed.bookingId ?? null),
    json,
    headers: parsed.serveNow && idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  };
}

/** One line of an order being composed: the catalog item and the quantity as typed. */
export interface ServiceOrderDraftLine {
  itemId: string;
  qtyText: string;
}
/** Parsed items of a draft, the valid flag and the preview total at current catalog prices (the backend reprices). */
export function serviceOrderDraft(lines: readonly ServiceOrderDraftLine[], catalog: readonly CatalogItem[]) {
  const items = lines.map((line) => ({
    itemId: line.itemId,
    qty: /^\d{1,6}$/.test(line.qtyText.trim()) ? Number(line.qtyText.trim()) : 0,
  }));
  const prices = new Map(catalog.map((item) => [item.id, item.price]));
  return {
    items,
    valid: items.length > 0 && items.every((item) => item.qty >= 1 && prices.has(item.itemId)),
    total: items.reduce((sum, item) => sum + item.qty * (prices.get(item.itemId) ?? 0), 0),
  };
}

export interface CreateServiceOrderDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/** Places a service order for a booking or a walk-in guest, optionally served (and charged or paid) at once. */
export function createServiceOrderMutationOptions(d: CreateServiceOrderDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: CreateServiceOrderInput) => {
      const { json, headers } = createServiceOrderRequest(input);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const order = unwrapApiResult(
        await d.client.request(serviceOrderPath(d.accommodationId), serviceOrderSchema, {
          method: 'POST',
          json,
          headers,
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: serviceOrderKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: inventoryKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: folioKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: reportKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
      return order;
    },
  });
}
