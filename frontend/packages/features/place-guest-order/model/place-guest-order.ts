import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { apiErrorCode, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  guestItemLimit,
  guestMinimartKeys,
  guestMinimartPath,
  guestOrderSchema,
  guestOrderSettlementSchema,
  type GuestItem,
  type GuestOrder,
} from '@repo/entities/guest-minimart';
import { taskKeys } from '@repo/entities/task';

// Source: backend inventory PlaceGuestOrderRequest (InventoryRequests.kt), PlaceGuestOrderService,
// InventoryTextLimits.NOTE, InventoryLimits.ORDER_ITEMS and InventoryIdempotency.MAX_KEY.
export const placeGuestOrderInputSchema = z.strictObject({
  settlement: guestOrderSettlementSchema,
  /** Optional reviewed authoritative total; new orders recheck it, matching retries retain it. */
  expectedTotal: z.number().int().min(0).optional(),
  note: z.string().trim().max(500).optional(),
  items: z
    .array(z.strictObject({ itemId: z.string().min(1), qty: z.number().int().min(1) }))
    .min(1)
    .max(100),
  /** Made once per ordering intent and reused by its retries, so a retry returns the order already placed. */
  idempotencyKey: z.string().trim().min(1).max(200),
});
export type PlaceGuestOrderInput = z.input<typeof placeGuestOrderInputSchema>;

/** The BPMN case Analytics opens for the guest; the order's delivery task consumes it, as a guest request does. */
export interface GuestOrderCase {
  caseId: string;
}

/** The request body and headers the backend receives; a blank note is left out. */
export function placeGuestOrderRequest(input: PlaceGuestOrderInput, processCase: GuestOrderCase) {
  const { idempotencyKey, note, ...rest } = placeGuestOrderInputSchema.parse(input);
  return {
    json: { ...rest, ...(note ? { note } : {}), ...processCase },
    headers: { 'Idempotency-Key': idempotencyKey },
  };
}

/** What one ordering intent contains; the same content keeps its Idempotency-Key. */
export type GuestOrderIntent = Omit<PlaceGuestOrderInput, 'idempotencyKey'>;
const signature = ({ settlement, note, items, expectedTotal }: GuestOrderIntent) =>
  JSON.stringify({
    settlement,
    note: note?.trim() || null,
    items: [...items].sort((a, b) => a.itemId.localeCompare(b.itemId) || a.qty - b.qty),
    ...(expectedTotal === undefined ? {} : { expectedTotal }),
  });
/**
 * The Idempotency-Key for [intent]: [previous]'s key while the cart, settlement and note are unchanged, a new one
 * once any of them changes, so an edited order is never mistaken for a retry.
 */
export function guestOrderIntentKey(
  previous: { signature: string; key: string } | null,
  intent: GuestOrderIntent,
  createKey: () => string,
) {
  const current = signature(intent);
  return previous?.signature === current ? previous : { signature: current, key: createKey() };
}

/** Quantities in the guest's cart by catalog item ID. */
export type GuestCart = Readonly<Record<string, number>>;
/**
 * The cart's lines at current catalog prices (VAT included; the backend reprices), dropping items no longer offered
 * and capping goods at their known remaining stock.
 */
export function guestOrderDraft(cart: GuestCart, catalog: readonly GuestItem[]) {
  const lines = catalog.flatMap((item) => {
    const qty = Math.min(cart[item.id] ?? 0, guestItemLimit(item));
    return qty >= 1 ? [{ item, qty, lineTotal: qty * item.price }] : [];
  });
  return {
    lines,
    items: lines.map(({ item, qty }) => ({ itemId: item.id, qty })),
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
  };
}

/** The cart after the guest changes one item by [delta], kept within 0 and the item's known remaining stock. */
export function changeGuestCart(cart: GuestCart, item: GuestItem, delta: number): GuestCart {
  const qty = Math.max(0, Math.min((cart[item.id] ?? 0) + delta, guestItemLimit(item)));
  const rest = Object.fromEntries(Object.entries(cart).filter(([id]) => id !== item.id));
  return qty ? { ...rest, [item.id]: qty } : rest;
}

export interface PlaceGuestOrderDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  /** Opens or reuses the cart's analytic case; an unused case expires as for guest requests. */
  startCase: () => Promise<GuestOrderCase>;
}

/** Opens the case, then places the guest's order; its delivery task joins the guest's requests. */
export function placeGuestOrderMutationOptions(d: PlaceGuestOrderDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: PlaceGuestOrderInput) => {
      placeGuestOrderInputSchema.parse(input);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const processCase = await d.startCase();
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const { json, headers } = placeGuestOrderRequest(input, processCase);
      try {
        const order = unwrapApiResult(
          await d.client.request(`${guestMinimartPath(d.accommodationId)}/orders`, guestOrderSchema, {
            method: 'POST',
            json,
            headers,
          }),
        );
        if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
        // The confirmed response remains visible even when the subsequent list refresh fails.
        d.queryClient.setQueryData<GuestOrder[]>(
          guestMinimartKeys.orders(d.sessionScope, d.accommodationId),
          (previous) => [order, ...(previous ?? []).filter((row) => row.id !== order.id)],
        );
        await Promise.all([
          d.queryClient.invalidateQueries({ queryKey: guestMinimartKeys.scope(d.sessionScope, d.accommodationId) }),
          d.queryClient.invalidateQueries({ queryKey: taskKeys.lists(d.sessionScope, d.accommodationId) }),
        ]);
        return order;
      } catch (error) {
        // The stock the catalog showed is stale: read it again so the cart can be corrected.
        if (apiErrorCode(error) === 'INVENTORY_ORDER_STOCK_SHORT' && d.getScope() === d.sessionScope)
          await d.queryClient.invalidateQueries({
            queryKey: guestMinimartKeys.items(d.sessionScope, d.accommodationId),
          });
        throw error;
      }
    },
  });
}
