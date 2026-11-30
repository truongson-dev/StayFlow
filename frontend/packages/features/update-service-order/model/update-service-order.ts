import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  orderPaymentMethodSchema,
  serviceOrderKeys,
  serviceOrderPath,
  serviceOrderSchema,
  type OrderPaymentMethod,
} from '@repo/entities/service-order';
import { inventoryKeys } from '@repo/entities/inventory';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { folioKeys } from '@repo/entities/folio';
import { reservationKeys } from '@repo/entities/reservation';
import { bookingKeys } from '@repo/entities/booking';
import { reportKeys } from '@repo/entities/report';
import { stockDispositionSchema, type StockDisposition } from './stock-disposition';

// Source: backend inventory Update/ChangeServiceOrderStatus/ReasonRequest and InventoryLimits.
export const orderItemInputSchema = z.strictObject({ itemId: z.string().min(1), qty: z.number().int().min(1) });
export const updateOrderInputSchema = z.strictObject({
  version: z.number().int().min(0),
  /** Absent keeps, `null` clears. */
  note: z.string().trim().max(500).nullable().optional(),
  /** Replaces every item. */
  items: z.array(orderItemInputSchema).min(1).max(100).optional(),
  stockDisposition: stockDispositionSchema.optional(),
});
export type UpdateOrderInput = z.input<typeof updateOrderInputSchema>;
/** Why an order is cancelled, as the cancel request carries it. */
export const cancelOrderReasonSchema = z.string().trim().min(1).max(500);
export type ServiceOrderAction =
  | {
      kind: 'status';
      id: string;
      status: 'PREPARING' | 'SERVED';
      /** Serving a walk-in order takes its payment: method and key are then required by the backend. */
      paymentMethod?: OrderPaymentMethod;
      idempotencyKey?: string;
    }
  | { kind: 'update'; id: string; input: UpdateOrderInput }
  | { kind: 'cancel'; id: string; reason: string; stockDisposition?: StockDisposition };

export interface UpdateServiceOrderDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

function orderRequest(accommodationId: string, action: ServiceOrderAction) {
  const path = serviceOrderPath(accommodationId, action.id);
  if (action.kind === 'update') {
    const input = updateOrderInputSchema.parse(action.input);
    return { path, method: 'PATCH', json: input.note === '' ? { ...input, note: null } : input };
  }
  if (action.kind === 'cancel') {
    return {
      path: `${path}/cancel`,
      method: 'POST',
      json: {
        reason: cancelOrderReasonSchema.parse(action.reason),
        stockDisposition: stockDispositionSchema.optional().parse(action.stockDisposition),
      },
    };
  }
  const key =
    action.idempotencyKey === undefined ? undefined : z.string().trim().min(1).max(200).parse(action.idempotencyKey);
  return {
    path: `${path}/status`,
    method: 'POST',
    json: {
      status: z.enum(['PREPARING', 'SERVED']).parse(action.status),
      paymentMethod: orderPaymentMethodSchema.optional().parse(action.paymentMethod),
    },
    headers: key ? { 'Idempotency-Key': key } : undefined,
  };
}

/** Console-side order handling: move status, edit an open order or cancel it (crediting money separately from physical stock outcomes). */
export function updateServiceOrderMutationOptions(d: UpdateServiceOrderDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: ServiceOrderAction) => {
      const { path, ...init } = orderRequest(d.accommodationId, action);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const order = unwrapApiResult(await d.client.request(path, serviceOrderSchema, init));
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
