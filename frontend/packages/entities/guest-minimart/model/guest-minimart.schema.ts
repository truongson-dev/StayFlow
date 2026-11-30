import { z } from 'zod';

// Source: backend inventory/adapter/inbound/web/response/InventoryResponses.kt (GuestItemResponse, GuestOrderResponse).
const moneySchema = z.number().int();
const instant = z.iso.datetime({ offset: true });
export const guestItemTypeSchema = z.enum(['GOODS', 'SERVICE']);
export const guestItemGroupSchema = z.enum(['FNB', 'MINIBAR', 'SPA', 'LAUNDRY', 'TRANSPORT', 'OTHER']);
export const guestOrderStatusSchema = z.enum(['NEW', 'PREPARING', 'SERVED', 'CANCELLED']);
/** Cash to the delivering housekeeper, or charged to the room's folio. */
export const guestOrderSettlementSchema = z.enum(['CASH', 'ROOM']);

/** An active catalog item as a guest sees it: the price includes VAT; `remaining` is set only for low-stock goods. */
export const guestItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: guestItemTypeSchema,
  group: guestItemGroupSchema,
  unit: z.string(),
  price: moneySchema,
  remaining: z.number().int().nullable(),
});
export type GuestItem = z.infer<typeof guestItemSchema>;
export type GuestItemGroup = z.infer<typeof guestItemGroupSchema>;
export const guestItemPageSchema = z.object({
  items: z.array(guestItemSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});

/** One of the guest's own orders; amounts include VAT and `taskId` is the request that delivers it. */
export const guestOrderSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: z.string(),
  status: guestOrderStatusSchema,
  settlement: guestOrderSettlementSchema,
  taskId: z.string(),
  total: moneySchema,
  note: z.string().nullable(),
  items: z.array(
    z.object({
      itemId: z.string(),
      itemName: z.string(),
      qty: z.number().int(),
      unitPrice: moneySchema,
      lineTotal: moneySchema,
    }),
  ),
  servedAt: instant.nullable(),
  cancelledAt: instant.nullable(),
  cancelReason: z.string().nullable(),
  createdAt: instant,
});
export type GuestOrder = z.infer<typeof guestOrderSchema>;
export type GuestOrderSettlement = z.infer<typeof guestOrderSettlementSchema>;
export const guestOrderPageSchema = z.object({
  items: z.array(guestOrderSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});

/** Goods with a known `remaining` of 0 are sold out; services and goods with ample stock can always be added. */
export function isGuestItemAvailable(item: Pick<GuestItem, 'type' | 'remaining'>): boolean {
  return item.type === 'SERVICE' || item.remaining === null || item.remaining > 0;
}

/** The most of one item the guest can put in the cart: the known remaining stock of goods, otherwise unbounded. */
export function guestItemLimit(item: Pick<GuestItem, 'type' | 'remaining'>): number {
  return item.type === 'GOODS' && item.remaining !== null ? item.remaining : Number.POSITIVE_INFINITY;
}

/** An order still being prepared; only such an order's request may be cancelled, and only before staff claim it. */
export function isGuestOrderOpen(order: Pick<GuestOrder, 'status'>): boolean {
  return order.status === 'NEW' || order.status === 'PREPARING';
}

/** Source: InventoryGuestController preview; inclusive line values, authoritative aggregate-VAT total. */
export const guestOrderPreviewSchema = z.object({
  items: z.array(
    z.object({
      itemId: z.string(),
      itemName: z.string(),
      qty: z.number().int(),
      unitPrice: z.number().int(),
      lineTotal: z.number().int(),
    }),
  ),
  total: z.number().int(),
});
export type GuestOrderPreview = z.infer<typeof guestOrderPreviewSchema>;
