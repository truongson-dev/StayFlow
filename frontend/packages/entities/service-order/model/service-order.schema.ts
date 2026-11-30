import { z } from 'zod';

// Source: backend inventory/adapter/inbound/web/response/InventoryResponses.kt (ServiceOrderResponse).
const moneySchema = z.number().int();
const instant = z.iso.datetime({ offset: true });
export const serviceOrderTypeSchema = z.enum(['FNB', 'SPA', 'LAUNDRY', 'TRANSPORT', 'OTHER']);
export const serviceOrderStatusSchema = z.enum(['NEW', 'PREPARING', 'SERVED', 'CANCELLED']);
/** Inventory `PaymentMethod`: how a walk-in order is paid when served. */
export const orderPaymentMethodSchema = z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'OTA_COLLECT']);
/** How a guest's own PWA order is settled: cash to the housekeeper on delivery, or charged to the room. */
export const guestSettlementSchema = z.enum(['CASH', 'ROOM']);
/** Cash the delivering housekeeper took (VAT included); `paymentId` is set once reception received it. */
export const guestCashSchema = z.object({
  collectedBy: z.string(),
  amount: moneySchema,
  collectedAt: instant,
  paymentId: z.string().nullable(),
  receivedAt: instant.nullable(),
});

export const serviceOrderSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: serviceOrderTypeSchema,
  /** Optional commercial origin; a native Reservation can own the charge without a Booking. */
  bookingId: z.string().nullable(),
  customerName: z.string().nullable(),
  status: serviceOrderStatusSchema,
  /** Before VAT. A booking order's VAT is added on the folio. */
  total: moneySchema,
  /** What the guest pays, VAT added; a walk-in sale collects this. */
  guestTotal: moneySchema,
  paymentMethod: orderPaymentMethodSchema.nullable(),
  cashEntryId: z.string().nullable(),
  note: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      itemId: z.string(),
      itemName: z.string(),
      qty: z.number().int(),
      unitPrice: moneySchema,
      lineTotal: moneySchema,
    }),
  ),
  version: z.number().int(),
  createdBy: z.object({ type: z.string(), id: z.string() }),
  servedAt: instant.nullable(),
  cancelledAt: instant.nullable(),
  cancelReason: z.string().nullable(),
  createdAt: instant,
  updatedAt: instant,
  /** Consuming stay for both desk and guest orders; only guest orders also have a delivery task. */
  reservationId: z.string().nullable().default(null),
  taskId: z.string().nullable().default(null),
  settlement: guestSettlementSchema.nullable().default(null),
  cash: guestCashSchema.nullable().default(null),
  /** Current booking or native-stay customer labels; a native stay has no invented Booking. */
  bookingCode: z.string().nullable().default(null),
  guestName: z.string().nullable().default(null),
  reservationCode: z.string().nullable().default(null),
  roomCode: z.string().nullable().default(null),
});
export const serviceOrderPageSchema = z.object({
  items: z.array(serviceOrderSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});

// Source: backend ServiceOrderPreviewResponse (POST /service-orders/preview).
export const serviceOrderPreviewSchema = z.object({ total: moneySchema, guestTotal: moneySchema });

// Source: backend PendingGuestCashResponse (GET /service-orders/guest-cash).
/** Guest order cash a housekeeper still holds for reception; `staffName` is null for a staff member who is gone. */
export const pendingGuestCashSchema = z.object({
  orderId: z.string(),
  orderCode: z.string(),
  bookingId: z.string().nullable(),
  bookingCode: z.string().nullable(),
  roomId: z.string().nullable(),
  staffId: z.string(),
  staffName: z.string().nullable(),
  amount: moneySchema,
  collectedAt: instant,
});
export const pendingGuestCashListSchema = z.array(pendingGuestCashSchema);

export interface PendingGuestCashFilter {
  bookingId?: string;
  reservationId?: string;
}
export interface ServiceOrderFilter {
  status?: ServiceOrderStatus;
  bookingId?: string;
  reservationId?: string;
}
export type ServiceOrderType = z.infer<typeof serviceOrderTypeSchema>;
export type ServiceOrderStatus = z.infer<typeof serviceOrderStatusSchema>;
export type OrderPaymentMethod = z.infer<typeof orderPaymentMethodSchema>;
export type ServiceOrder = z.infer<typeof serviceOrderSchema>;
export type ServiceOrderPreview = z.infer<typeof serviceOrderPreviewSchema>;
export type GuestSettlement = z.infer<typeof guestSettlementSchema>;
export type GuestCash = z.infer<typeof guestCashSchema>;
export type PendingGuestCash = z.infer<typeof pendingGuestCashSchema>;

/** A POS sale has neither a Booking account nor a consuming Reservation. A hotel walk-in stay is charged to its Folio. */
export const isWalkInOrder = (order: Pick<ServiceOrder, 'bookingId' | 'reservationId'>) =>
  order.bookingId === null && order.reservationId === null;
/** The amount the desk shows: what a walk-in sale collects, the before-VAT total of an order on a folio. */
export const orderAmount = (order: Pick<ServiceOrder, 'bookingId' | 'reservationId' | 'total' | 'guestTotal'>) =>
  isWalkInOrder(order) ? order.guestTotal : order.total;
/** A guest's own order moves with its delivery task; the desk can only cancel it (INVENTORY_ORDER_GUEST_MANAGED). */
export const isGuestOrder = (order: Pick<ServiceOrder, 'taskId'>) => order.taskId !== null;
/** Cash the housekeeper collected that reception has not received yet. */
export const hasPendingCash = (order: Pick<ServiceOrder, 'cash'>) =>
  order.cash !== null && order.cash.paymentId === null;
/**
 * Who the desk names for an order: POS customer, booker or native primary guest, then the available account code;
 * `bookingCode` is the booking reference shown beside a name, null when the name already is the code.
 */
export const serviceOrderCustomer = (
  order: Pick<ServiceOrder, 'customerName' | 'guestName' | 'bookingCode' | 'reservationCode'>,
): { name: string | null; bookingCode: string | null } => {
  const name = order.customerName ?? order.guestName ?? order.bookingCode ?? order.reservationCode;
  return { name, bookingCode: name === order.bookingCode ? null : order.bookingCode };
};
/** Backend transitions: NEW → PREPARING → SERVED, or NEW → SERVED; a guest order follows its task instead. */
export const nextOrderStatuses = (order: Pick<ServiceOrder, 'status' | 'taskId'>): ('PREPARING' | 'SERVED')[] =>
  isGuestOrder(order)
    ? []
    : order.status === 'NEW'
      ? ['PREPARING', 'SERVED']
      : order.status === 'PREPARING'
        ? ['SERVED']
        : [];
/** New and preparing desk orders change; a served one only while charged to a booking folio. */
export const canEditOrder = (order: Pick<ServiceOrder, 'status' | 'bookingId' | 'reservationId' | 'taskId'>) =>
  !isGuestOrder(order) &&
  (order.status === 'NEW' || order.status === 'PREPARING' || (order.status === 'SERVED' && !isWalkInOrder(order)));
/** Cash a housekeeper still holds is received before the order can be cancelled (INVENTORY_ORDER_CASH_PENDING). */
export const canCancelOrder = (order: Pick<ServiceOrder, 'status' | 'cash'>) =>
  order.status !== 'CANCELLED' && !hasPendingCash(order);

/** Append-only physical reconciliation, separate from payment/folio credits. Names are current catalog labels. */
export const orderStockAdjustmentSchema = z.object({
  version: z.number().int(),
  itemId: z.string(),
  itemName: z.string(),
  returnedQty: z.number().int().nonnegative(),
  consumedQty: z.number().int().nonnegative(),
  wastedQty: z.number().int().nonnegative(),
  reason: z.string(),
  actor: z.object({ type: z.string(), id: z.string() }),
  occurredAt: instant,
});
export const orderStockAdjustmentListSchema = z.array(orderStockAdjustmentSchema);
