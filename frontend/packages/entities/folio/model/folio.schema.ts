import { z } from 'zod';

// Source: billing/adapter/inbound/web/response/BillingResponses.kt and billing/domain/model/BillingValues.kt.
const instant = z.iso.datetime({ offset: true });
const actorSchema = z.object({ type: z.string(), id: z.string() });

export const folioChargeTypeSchema = z.enum([
  'ROOM',
  'DISCOUNT',
  'SURCHARGE',
  'SERVICE',
  'EXTRA',
  'ADJUSTMENT',
  'CANCELLATION_FEE',
]);
export const paymentMethodSchema = z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'OTA_COLLECT', 'DIRECT_BILL']);
/**
 * Settled through a finance receivable instead of the cash book: OTA_COLLECT is owed by the OTA, DIRECT_BILL
 * ("Chuyển cho bên khác trả") by the debtor the desk named. Neither touches the cash shift.
 */
export const onAccountMethods = ['OTA_COLLECT', 'DIRECT_BILL'] as const satisfies readonly PaymentMethod[];
/** Methods the desk picks for a payment; DIRECT_BILL only comes from a balance transfer. */
export const paymentMethods = paymentMethodSchema.options.filter((method) => method !== 'DIRECT_BILL');
/** Methods that give money back through the desk. */
export const moneyMethods = paymentMethodSchema.options.filter((method) => !isOnAccount(method));
export function isOnAccount(method: PaymentMethod): method is (typeof onAccountMethods)[number] {
  return (onAccountMethods as readonly PaymentMethod[]).includes(method);
}

/**
 * `amount` is signed and before VAT: discounts and negative adjustments lower the total. `vatPercent` is the VAT
 * locked when the line was posted; null means not subject to VAT (KCT), with `vatAmount` 0.
 */
export const folioChargeSchema = z.object({
  id: z.string(),
  type: folioChargeTypeSchema,
  description: z.string(),
  quantity: z.number().int(),
  unitAmount: z.number().int(),
  amount: z.number().int(),
  vatPercent: z.number().int().nullable(),
  vatAmount: z.number().int(),
  refType: z.string().nullable(),
  refId: z.string().nullable(),
  createdBy: actorSchema.nullable(),
  createdAt: instant,
  updatedAt: instant,
  /** The room this line belongs to. Always known; it labels the line and never routes it to another folio. */
  originReservationId: z.string(),
});
/**
 * `amount` is positive for both kinds; a REFUND returns money. Exactly one of `cashEntryId` (money through the desk)
 * and `debtId` (the receivable a payment on account opened, or a refund on account credited) is set.
 */
export const paymentSchema = z.object({
  id: z.string(),
  folioId: z.string(),
  kind: z.enum(['PAYMENT', 'REFUND']),
  method: paymentMethodSchema,
  amount: z.number().int(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  cashEntryId: z.string().nullable(),
  cashShiftId: z.string().nullable(),
  debtId: z.string().nullable(),
  sourcePaymentId: z.string().nullable().optional(),
  /** The one room this payment was taken for; absent means the whole group. A label: it is never split. */
  reservationId: z.string().nullable().optional(),
  receivedBy: actorSchema,
  paidAt: instant,
});
export const settledReceivableRefundSourceSchema = z.object({
  sourcePaymentId: z.string(),
  debtId: z.string(),
  partyName: z.string(),
  method: z.enum(['OTA_COLLECT', 'DIRECT_BILL']),
  settledRefundable: z.number().int().nonnegative(),
});

/**
 * Money of one payment moved between two folios of a booking: never a new payment, so it stays out of `payments` and
 * only `paid` counts it. Undoing a move writes the opposite row.
 */
export const folioTransferSchema = z.object({
  id: z.string(),
  paymentId: z.string(),
  method: paymentMethodSchema,
  fromFolioId: z.string(),
  toFolioId: z.string(),
  amount: z.number().int().positive(),
  createdAt: instant,
});

/**
 * `total` = `subtotal` (before VAT) + `vat`; `balance` = total − payments + refunds ± transfers; negative means
 * overpaid.
 */
export const folioSchema = z.object({
  id: z.string(),
  bookingId: z.string().nullable(),
  status: z.enum(['OPEN', 'CLOSED']),
  closedAt: instant.nullable(),
  subtotal: z.number().int(),
  vat: z.number().int(),
  total: z.number().int(),
  paid: z.number().int(),
  balance: z.number().int(),
  /** Cash already collected by housekeeping, awaiting reception. It is not a posted payment yet. */
  pendingCashAmount: z.number().int().nonnegative().optional(),
  charges: z.array(folioChargeSchema),
  payments: z.array(paymentSchema),
  settledReceivableRefundSources: z.array(settledReceivableRefundSourceSchema).optional(),
  transfers: z.array(folioTransferSchema),
  createdAt: instant,
  updatedAt: instant,
});
/** `idempotent` is true when the Idempotency-Key replayed an earlier record. */
export const paymentRecordSchema = z.object({
  payment: paymentSchema,
  balance: z.number().int(),
  idempotent: z.boolean(),
});

export type FolioChargeType = z.infer<typeof folioChargeTypeSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type FolioCharge = z.infer<typeof folioChargeSchema>;
export type Payment = z.infer<typeof paymentSchema>;
export type FolioTransfer = z.infer<typeof folioTransferSchema>;
export type Folio = z.infer<typeof folioSchema>;
export type PaymentRecord = z.infer<typeof paymentRecordSchema>;

/** What the guest still needs to pay; pending housekeeping cash must not be collected twice or treated as refundable. */
export const amountToCollect = (folio: Pick<Folio, 'balance' | 'pendingCashAmount'>) =>
  Math.max(0, folio.balance - (folio.pendingCashAmount ?? 0));

const signed = (payment: Pick<Payment, 'kind' | 'amount'>) =>
  payment.kind === 'PAYMENT' ? payment.amount : -payment.amount;

/** What transfers added to or took from each payment on this folio, by payment id (FolioFunds). */
const movedMoney = (folio: Pick<Folio, 'id' | 'transfers'>) => {
  const moved = new Map<string, { method: PaymentMethod; amount: number }>();
  for (const { paymentId, method, toFolioId, amount } of folio.transfers)
    moved.set(paymentId, {
      method,
      amount: (moved.get(paymentId)?.amount ?? 0) + (toFolioId === folio.id ? amount : -amount),
    });
  return moved;
};

/**
 * The most a refund in money can return: the overpaid part, never more than reached the desk, i.e. `paid` less what
 * was settled on account (FolioBalance.refundable).
 */
export const refundableAmount = (folio: Pick<Folio, 'id' | 'balance' | 'paid' | 'payments' | 'transfers'>) => {
  // Explicit settled-source refunds retain debtId, so their signed amount also reduces onAccount.
  // This mirrors FolioBalance.received/refundable without consuming ordinary payment capacity twice.
  const own = folio.payments.filter((payment) => payment.debtId !== null).reduce((sum, p) => sum + signed(p), 0);
  const moved = [...movedMoney(folio).values()]
    .filter(({ method }) => isOnAccount(method))
    .reduce((sum, { amount }) => sum + amount, 0);
  return Math.min(Math.max(0, -folio.balance), Math.max(0, folio.paid - own - moved));
};

/**
 * The most a refund on account of [method] can give back by crediting a receivable: the overpaid part, never more
 * than one payment of that method still holds after earlier credits (BillingPolicy.creditable).
 */
export const creditableAmount = (
  folio: Pick<Folio, 'id' | 'balance' | 'payments' | 'transfers'>,
  method: PaymentMethod,
) => {
  const credited = new Map<string, number>();
  for (const payment of folio.payments)
    if (payment.kind === 'REFUND' && payment.debtId !== null)
      credited.set(payment.debtId, (credited.get(payment.debtId) ?? 0) + payment.amount);
  const moved = movedMoney(folio);
  const held = folio.payments
    .filter((payment) => payment.kind === 'PAYMENT' && payment.method === method && payment.debtId !== null)
    .map(
      (payment) => payment.amount + (moved.get(payment.id)?.amount ?? 0) - (credited.get(payment.debtId ?? '') ?? 0),
    );
  const own = new Set(folio.payments.map((payment) => payment.id));
  const arrived = [...moved]
    .filter(([paymentId, entry]) => !own.has(paymentId) && entry.method === method)
    .map(([, entry]) => entry.amount);
  return Math.min(Math.max(0, -folio.balance), Math.max(0, ...held, ...arrived));
};

/** Booking states whose remaining balance may be transferred to a receivable (BillingPolicy.TRANSFERABLE). */
export const receivableTransferStatuses = ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'] as const;
export const transfersBalance = (status: string) => (receivableTransferStatuses as readonly string[]).includes(status);

/** Whether any line was charged VAT; folios of a hotel with `tax.vat` off show no VAT breakdown. */
export const chargesVat = (folio: Pick<Folio, 'charges'>) =>
  folio.charges.some((charge) => (charge.vatPercent ?? 0) > 0);

const sumOf = (charges: readonly FolioCharge[]) => charges.reduce((sum, charge) => sum + charge.amount, 0);

/** A past ADJUSTMENT line that waived no-show and cancellation fees; not a manual correction. */
const isFeeWaiver = (charge: FolioCharge) => charge.type === 'ADJUSTMENT' && charge.refType === 'FEE_WAIVER';

/**
 * How much more adjustments may reduce the folio: its room amount (ROOM + DISCOUNT) net of earlier manual adjustments.
 * Past fee waivers were capped by the fees instead (BillingPolicy.adjustable).
 */
export const maxAdjustmentReduction = (folio: Pick<Folio, 'charges'>) => {
  const room = Math.max(
    0,
    sumOf(folio.charges.filter((charge) => charge.type === 'ROOM' || charge.type === 'DISCOUNT')),
  );
  return Math.max(
    0,
    room + sumOf(folio.charges.filter((charge) => charge.type === 'ADJUSTMENT' && !isFeeWaiver(charge))),
  );
};

/**
 * Line refs whose `refId` is a booking room: its room nights (`BOOKING_ROOM`, also a removed room's fee), its early
 * check-in surcharge (B78) and its own late check-out surcharge (B74). Other lines belong to the whole booking.
 */
const roomRefTypes: ReadonlySet<string> = new Set(['BOOKING_ROOM', 'EARLY_CHECK_IN', 'ROOM_LATE_CHECK_OUT']);
/** CO-04: an extra charge of one room leaving alone, ref id `<bookingRoomId>:<position>`. */
const ROOM_CHECKOUT_EXTRA = 'ROOM_CHECKOUT_EXTRA';
/** The booking room a line was posted for, or null for a line of the whole booking. */
export const chargeBookingRoomId = (charge: Pick<FolioCharge, 'refType' | 'refId'>) => {
  if (charge.refType === ROOM_CHECKOUT_EXTRA) return charge.refId?.split(':')[0] ?? null;
  return charge.refType !== null && roomRefTypes.has(charge.refType) ? charge.refId : null;
};

/** R7-13: the groups a folio's subtotal is explained by, in reading order; SERVICE and EXTRA lines are one group. */
export const folioChargeGroups = [
  'ROOM',
  'DISCOUNT',
  'SURCHARGE',
  'SERVICE',
  'CANCELLATION_FEE',
  'ADJUSTMENT',
] as const;
export type FolioChargeGroup = (typeof folioChargeGroups)[number];
const chargeGroup = (type: FolioChargeType): FolioChargeGroup => (type === 'EXTRA' ? 'SERVICE' : type);

/**
 * The folio's lines summed by group (signed, before VAT), leaving out groups that come to zero. The groups add up to
 * the folio's `subtotal`, which is the sum of every line.
 */
export const folioBreakdown = (folio: Pick<Folio, 'charges'>) =>
  folioChargeGroups
    .map((group) => ({
      group,
      amount: sumOf(folio.charges.filter((charge) => chargeGroup(charge.type) === group)),
    }))
    .filter(({ amount }) => amount !== 0);

/** Whether the folio's total holds more than the room nights and their discounts: surcharges, services, fees. */
export const chargesBeyondRoom = (folio: Pick<Folio, 'charges'>) =>
  folioBreakdown(folio).some(({ group }) => group !== 'ROOM' && group !== 'DISCOUNT');

/** Explicit receivable selection; an absent/stale source must never fall back to ordinary money. */
export function settledReceivableRefundMaximum(
  folio: Pick<Folio, 'balance' | 'settledReceivableRefundSources'>,
  sourcePaymentId: string,
) {
  const source = folio.settledReceivableRefundSources?.find((entry) => entry.sourcePaymentId === sourcePaymentId);
  return Math.min(Math.max(0, -folio.balance), source?.settledRefundable ?? 0);
}

/** Keep the original receipt attached to each explicit source so equal party names remain distinguishable. */
export function settledReceivableRefundOptions(folio: Pick<Folio, 'payments' | 'settledReceivableRefundSources'>) {
  return (folio.settledReceivableRefundSources ?? []).flatMap((source) => {
    const payment = folio.payments.find((entry) => entry.id === source.sourcePaymentId && entry.kind === 'PAYMENT');
    return source.settledRefundable > 0 && payment
      ? [{ ...source, originalAmount: payment.amount, paidAt: payment.paidAt }]
      : [];
  });
}
