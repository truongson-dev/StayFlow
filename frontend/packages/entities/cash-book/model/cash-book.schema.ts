import { z } from 'zod';

// Source: backend finance/adapter/inbound/web/response/FinanceResponses.kt and domain/model enums.
export const cashDirectionSchema = z.enum(['IN', 'OUT']);
export const cashGroupSchema = z.enum([
  'ROOM_PAYMENT',
  'SERVICE',
  'DEPOSIT',
  'REFUND',
  'UTILITY',
  'SALARY',
  'SUPPLIER',
  'OTHER_IN',
  'OTHER_OUT',
]);
export const paymentMethodSchema = z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'OTA_COLLECT']);
/** Entries another context owns (payment, settlement, service order) are reversed there, never voided here. */
export const cashRefTypeSchema = z.enum([
  'PAYMENT',
  'DEBT_SETTLEMENT',
  'SERVICE_ORDER',
  'INVENTORY_DOCUMENT',
  'TASK',
  'CASH_ENTRY_VOID',
]);
export const cashEntryStatusSchema = z.enum(['POSTED', 'VOID']);
export const financeActorSchema = z.object({ type: z.string(), id: z.string() });
/** Whole VND; zod integers are bounded to safe integers. */
export const moneySchema = z.number().int();

export const cashEntrySchema = z.object({
  id: z.string(),
  shiftId: z.string().nullable(),
  businessDate: z.iso.date(),
  direction: cashDirectionSchema,
  group: cashGroupSchema,
  amount: moneySchema,
  method: paymentMethodSchema,
  refType: cashRefTypeSchema.nullable(),
  refId: z.string().nullable(),
  note: z.string().nullable(),
  status: cashEntryStatusSchema,
  voidReason: z.string().nullable(),
  voidedAt: z.iso.datetime({ offset: true }).nullable(),
  voidedBy: financeActorSchema.nullable(),
  voidOfId: z.string().nullable(),
  createdBy: financeActorSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export const financePageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number().int(), size: z.number().int(), hasNext: z.boolean() });
export const cashEntryPageSchema = financePageSchema(cashEntrySchema);
export const cashSummarySchema = z.object({
  totalIn: moneySchema,
  totalOut: moneySchema,
  net: moneySchema,
  byGroup: z.array(z.object({ group: cashGroupSchema, direction: cashDirectionSchema, amount: moneySchema })),
  /** The same filtered range per payment method, so a screen never sums one page of rows. */
  byMethod: z.array(z.object({ method: paymentMethodSchema, direction: cashDirectionSchema, amount: moneySchema })),
});
export const cashBusinessDateSchema = z.object({ businessDate: z.iso.date() });
export const voidCashEntryResultSchema = z.object({ voided: cashEntrySchema, reversal: cashEntrySchema });

/** Server-side filters of the cash book; dates are business days of the accommodation. */
export interface CashEntryFilter {
  direction?: CashDirection;
  group?: CashGroup;
  method?: PaymentMethod;
  shiftId?: string;
  from?: string;
  to?: string;
}
export interface CashRange {
  from?: string;
  to?: string;
}

export type CashDirection = z.infer<typeof cashDirectionSchema>;
export type CashGroup = z.infer<typeof cashGroupSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type CashRefType = z.infer<typeof cashRefTypeSchema>;
export type CashEntry = z.infer<typeof cashEntrySchema>;
export type CashSummary = z.infer<typeof cashSummarySchema>;
export type FinanceActor = z.infer<typeof financeActorSchema>;

/** Every group a line of each direction carries, for filtering the cash book. */
export const cashGroupsByDirection: Readonly<Record<CashDirection, readonly CashGroup[]>> = {
  IN: ['ROOM_PAYMENT', 'SERVICE', 'DEPOSIT', 'OTHER_IN'],
  OUT: ['REFUND', 'UTILITY', 'SALARY', 'SUPPLIER', 'OTHER_OUT'],
};

/**
 * The groups a hand-made line may use, per direction. Room payments, services, deposits, refunds and supplier
 * payments are posted by their own flows; the backend refuses them here (FINANCE_GROUP_OWNED).
 */
export const manualCashGroupsByDirection: Readonly<Record<CashDirection, readonly CashGroup[]>> = {
  IN: ['OTHER_IN'],
  OUT: ['UTILITY', 'SALARY', 'OTHER_OUT'],
};

/** Only a posted, hand-made entry is voided in the cash book; owned entries are reversed by their owner. */
export const canVoidCashEntry = (entry: CashEntry) =>
  entry.status === 'POSTED' &&
  entry.refType !== 'PAYMENT' &&
  entry.refType !== 'DEBT_SETTLEMENT' &&
  entry.refType !== 'SERVICE_ORDER' &&
  entry.refType !== 'INVENTORY_DOCUMENT' &&
  entry.refType !== 'CASH_ENTRY_VOID';
