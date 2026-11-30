import { z } from 'zod';

// Source: finance/adapter/inbound/web/response/FinanceResponses.kt and finance/domain/model (CashShiftMode,
// CashShiftStatus, CloseMethod, CashDenomination).
const instant = z.iso.datetime({ offset: true });
const actorSchema = z.object({ type: z.string(), id: z.string() });

export const cashShiftModeSchema = z.enum(['OFF', 'DAILY', 'HANDOVER']);
export const closeMethodSchema = z.enum(['MANUAL', 'QUICK_SYSTEM']);
export const cashShiftStatusSchema = z.enum(['OPEN', 'CLOSED']);
/**
 * Vietnamese banknotes the close count accepts, largest first (finance CashDenominations.ALLOWED). The 500 and 200
 * notes are legal tender and 8% VAT leaves hundreds in a bill, so a drawer can balance to the đồng (R5-08).
 */
export const cashDenominations = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200] as const;

export const cashShiftSchema = z.object({
  id: z.string(),
  businessDate: z.iso.date(),
  sequence: z.number().int(),
  modeAtOpen: cashShiftModeSchema,
  status: cashShiftStatusSchema,
  openingCash: z.number().int(),
  cashIn: z.number().int(),
  cashOut: z.number().int(),
  entryCount: z.number().int(),
  expectedCash: z.number().int(),
  countedCash: z.number().int().nullable(),
  variance: z.number().int().nullable(),
  countedDenominations: z.record(z.string(), z.number().int()).nullable(),
  closeMethod: closeMethodSchema.nullable(),
  openNote: z.string().nullable(),
  handoverNote: z.string().nullable(),
  openedBy: actorSchema,
  closedBy: actorSchema.nullable(),
  openedAt: instant,
  closedAt: instant.nullable(),
  /** Still open past its business day. */
  overdue: z.boolean(),
});
export const cashShiftPageSchema = z.object({
  items: z.array(cashShiftSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});
/** `GET /cash-shifts/current`: the policy mode drives whether cash needs an open shift. */
export const currentCashShiftSchema = z.object({
  mode: cashShiftModeSchema,
  businessDate: z.iso.date(),
  shift: cashShiftSchema.nullable(),
});

/** `GET /cash-shifts` filter: [from]/[to] are inclusive business dates. */
export interface CashShiftHistoryFilter {
  status?: CashShiftStatus;
  from?: string;
  to?: string;
}

export type CashShiftMode = z.infer<typeof cashShiftModeSchema>;
export type CashShiftStatus = z.infer<typeof cashShiftStatusSchema>;
export type CloseMethod = z.infer<typeof closeMethodSchema>;
export type CashShift = z.infer<typeof cashShiftSchema>;
export type CurrentCashShift = z.infer<typeof currentCashShiftSchema>;
export type CashDenominationCount = Partial<Record<(typeof cashDenominations)[number], number>>;

/** Total of a banknote count. */
export const countedTotal = (count: CashDenominationCount) =>
  cashDenominations.reduce((sum, value) => sum + value * (count[value] ?? 0), 0);

/**
 * Whether cash work needs a shift first: `OFF` never does; otherwise an OPEN shift that is not overdue is required
 * (FINANCE_SHIFT_REQUIRED / FINANCE_SHIFT_OVERDUE).
 */
export function cashShiftAttention(current: CurrentCashShift): 'none' | 'open-required' | 'overdue' {
  if (current.mode === 'OFF') return 'none';
  if (!current.shift || current.shift.status !== 'OPEN') return 'open-required';
  return current.shift.overdue ? 'overdue' : 'none';
}

/** Staff on a live work shift who may close a cash shift; `expectedEndAt` ends that work shift. */
export const cashShiftCloserSchema = z.object({ staffId: z.string(), expectedEndAt: instant });
export const cashShiftClosersSchema = z.array(cashShiftCloserSchema);
export type CashShiftCloser = z.infer<typeof cashShiftCloserSchema>;
