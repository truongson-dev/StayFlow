import {
  agingBuckets,
  isDebtOpen,
  type Debt,
  type DebtContactDraft,
  type DebtKind,
  type DebtStatus,
  type DebtSummary,
} from '@repo/entities/debt';
import type { Supplier } from '@repo/entities/inventory';

export type DebtStatusFilter = DebtStatus | 'UNSETTLED' | '';
export interface DebtFilters {
  kind: DebtKind | '';
  status: DebtStatusFilter;
}
export interface DebtFilterState {
  visible: DebtFilters;
  ordinary: DebtFilters;
  preset: boolean;
}
export type DebtFilterAction =
  | { type: 'preset'; active: boolean }
  | { type: 'kind'; kind: DebtFilters['kind'] }
  | { type: 'status'; status: DebtStatusFilter }
  | { type: 'ordinary'; filters: DebtFilters };

const ordinaryDebtFilters = (): DebtFilters => ({ kind: 'AR', status: '' });
const unsettledDebtFilters = (): DebtFilters => ({ kind: '', status: 'UNSETTLED' });

export function createDebtFilterState(preset: boolean): DebtFilterState {
  const ordinary = ordinaryDebtFilters();
  return { visible: preset ? unsettledDebtFilters() : ordinary, ordinary, preset };
}

/** Dashboard temporarily overlays the ordinary filters; leaving it restores the exact user choice kept underneath. */
export function debtFilterReducer(state: DebtFilterState, action: DebtFilterAction): DebtFilterState {
  if (action.type === 'preset') {
    if (action.active === state.preset) return state;
    return {
      ...state,
      preset: action.active,
      visible: action.active ? unsettledDebtFilters() : state.ordinary,
    };
  }
  if (action.type === 'ordinary') {
    return { visible: action.filters, ordinary: action.filters, preset: false };
  }
  const visible =
    action.type === 'kind' ? { ...state.visible, kind: action.kind } : { ...state.visible, status: action.status };
  if (state.preset && !(action.type === 'status' && action.status !== 'UNSETTLED')) return { ...state, visible };
  return { visible, ordinary: visible, preset: false };
}

/** Vietnamese catalog keys of the finance debt codes; the kinds and aging buckets live in `shared/lib` with the reports. */
export const debtStatusLabels: Readonly<Record<DebtStatus, string>> = {
  OPEN: 'Chưa thanh toán',
  PARTIAL: 'Thanh toán một phần',
  SETTLED: 'Đã tất toán',
  VOID: 'Đã hủy',
};
export const debtStatusTone = (status: DebtStatus) =>
  status === 'SETTLED' ? 'success' : status === 'PARTIAL' ? 'info' : status === 'VOID' ? 'neutral' : 'warning';

/**
 * Vietnamese catalog keys of the documents that open a debt. A folio receivable is a stay balance or an OTA-collected
 * payment moved to accounts receivable ("Chuyển công nợ"); its note starts with the booking code.
 */
export const debtSourceLabels: Readonly<Record<string, string>> = {
  FOLIO_PAYMENT: 'Từ hóa đơn lưu trú',
};
/** Where a sourced debt came from, followed by its note; null for a manual debt or an unknown source. */
export function debtOrigin(debt: Pick<Debt, 'sourceType' | 'note'>, translate: (key: string) => string) {
  const source = debt.sourceType ? debtSourceLabels[debt.sourceType] : undefined;
  return source ? [translate(source), debt.note].filter(Boolean).join(' · ') : null;
}

/** The phone and email a supplier's profile holds; it has no contact person. */
export type SupplierContact = Pick<Supplier, 'phone' | 'email'>;

/**
 * The contact draft after the payable's supplier changes from [previous] to [next] (either may be none). Picking a
 * supplier fills a part only when it is empty or still the previous supplier's own value, so what the user typed or
 * changed is never wiped; the person is never filled. Choosing no supplier clears only what a supplier had filled.
 */
export function contactAfterSupplierChange(
  current: DebtContactDraft,
  previous: SupplierContact | undefined,
  next: SupplierContact | undefined,
): DebtContactDraft {
  const part = (typed: string, before: string | null | undefined, after: string | null | undefined) =>
    typed.trim() === '' || typed === (before ?? '') ? (after ?? '') : typed;
  return {
    contactName: current.contactName,
    contactPhone: part(current.contactPhone, previous?.phone, next?.phone),
    contactEmail: part(current.contactEmail, previous?.email, next?.email),
  };
}

/** Aging of one kind in bucket order; a kind absent from the summary owes nothing. */
export function agingOf(summary: DebtSummary, kind: DebtKind) {
  const row = summary.items.find((item) => item.kind === kind);
  return {
    totalRemaining: row?.totalRemaining ?? 0,
    buckets: agingBuckets.map((bucket) => ({ bucket, amount: row?.buckets[bucket] ?? 0 })),
  };
}

/** Still owed first (oldest due date first, undated last), then settled and void by newest. */
export function sortDebts(debts: readonly Debt[]) {
  return [...debts].sort((a, b) => {
    if (isDebtOpen(a) !== isDebtOpen(b)) return isDebtOpen(a) ? -1 : 1;
    if (isDebtOpen(a)) {
      if (a.dueDate !== b.dueDate) {
        if (a.dueDate === null) return 1;
        if (b.dueDate === null) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}
