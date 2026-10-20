import { z } from 'zod';

// Source: backend finance/adapter/inbound/web/response/FinanceResponses.kt (DebtResponse, DebtSummaryResponse).
const moneySchema = z.number().int();
const financeActorSchema = z.object({ type: z.string(), id: z.string() });
/** Same finance `PaymentMethod` the cash book uses; a settlement records its cash entry with it. */
export const settlementMethodSchema = z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET', 'OTA_COLLECT']);
export const debtKindSchema = z.enum(['AR', 'AP']);
export const debtStatusSchema = z.enum(['OPEN', 'PARTIAL', 'SETTLED', 'VOID']);
/**
 * `DebtAgingBucket.label`: days past the due date (B94); `current` is not yet due (due today or later, or no due
 * date).
 */
export const agingBucketSchema = z.enum(['current', '1-30', '31-60', '61-90', '90+']);
export const agingBuckets = agingBucketSchema.options;

/** What any debt-opening request accepts as a contact; a part is optional for the caller to decide. Source: `DebtContact`. */
export const debtContactInput = {
  contactName: z.string().trim().max(160),
  contactPhone: z.string().trim().max(40),
  /** A supplier's email rule, deliberately looser than `z.email()`. */
  contactEmail: z
    .string()
    .trim()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+$/),
};

export const debtSchema = z.object({
  id: z.string(),
  code: z.string(),
  kind: debtKindSchema,
  supplierId: z.string().nullable(),
  bookingId: z.string().nullable(),
  /** Set when another document opened the debt (a posted inventory receipt); its total is then fixed. */
  sourceType: z.string().nullable(),
  sourceId: z.string().nullable(),
  partyName: z.string(),
  /** The debt's own copy of whom to call; a supplier's later edit never rewrites it. Absent parts are `null`. */
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  total: moneySchema,
  settled: moneySchema,
  remaining: moneySchema,
  dueDate: z.iso.date().nullable(),
  status: debtStatusSchema,
  agingBucket: agingBucketSchema,
  note: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const debtPageSchema = z.object({
  items: z.array(debtSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});
export const debtSummarySchema = z.object({
  asOf: z.iso.date(),
  items: z.array(
    z.object({
      kind: debtKindSchema,
      totalRemaining: moneySchema,
      buckets: z.record(agingBucketSchema, moneySchema),
    }),
  ),
});
export const debtSettlementSchema = z.object({
  id: z.string(),
  debtId: z.string(),
  amount: moneySchema,
  method: settlementMethodSchema,
  cashEntryId: z.string(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  createdBy: financeActorSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export const settleDebtResultSchema = z.object({ settlement: debtSettlementSchema, debt: debtSchema });

export interface DebtFilter {
  kind?: DebtKind;
  status?: DebtStatus;
}
export type DebtKind = z.infer<typeof debtKindSchema>;
export type DebtStatus = z.infer<typeof debtStatusSchema>;
export type AgingBucket = z.infer<typeof agingBucketSchema>;
export type Debt = z.infer<typeof debtSchema>;
export type DebtSummary = z.infer<typeof debtSummarySchema>;
export type DebtSettlement = z.infer<typeof debtSettlementSchema>;
export type SettlementMethod = z.infer<typeof settlementMethodSchema>;

/** A debt is still owed while nothing or only part of it is settled. */
export const isDebtOpen = (debt: Pick<Debt, 'status'>) => debt.status === 'OPEN' || debt.status === 'PARTIAL';
/** Backend rules mirrored for the actions offered: settle what is still owed. */
export const canSettleDebt = (debt: Debt) => debt.status !== 'VOID' && debt.remaining > 0;
/** A manual debt without settlements is voided; a sourced one ends with its document. */
export const canVoidDebt = (debt: Debt) => debt.status !== 'VOID' && debt.sourceType === null && debt.settled === 0;
/** Party, due date and note stay editable until void; the total only on a manual debt, never below settled. */
export const canEditDebt = (debt: Debt) => debt.status !== 'VOID';
export const canEditDebtTotal = (debt: Debt) => debt.status !== 'VOID' && debt.sourceType === null;

/**
 * An open debt whose due date is before the hotel's business date [today] (`YYYY-MM-DD`), the backend's aging rule:
 * a debt due today, or without a due date, is not overdue yet.
 */
export const isDebtOverdue = (debt: Pick<Debt, 'status' | 'dueDate'>, today: string) =>
  isDebtOpen(debt) && debt.dueDate !== null && debt.dueDate < today;
