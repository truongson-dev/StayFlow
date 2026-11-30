import { isDebtOpen, type Debt, type DebtKind } from '@repo/entities/debt';

/** Debts still owed, the earliest due first; a debt without a due date comes last. */
export function openDebts(debts: readonly Debt[]): Debt[] {
  return debts
    .filter(isDebtOpen)
    .sort(
      (a, b) =>
        (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
        b.remaining - a.remaining ||
        a.code.localeCompare(b.code),
    );
}

export interface DebtSection {
  kind: DebtKind;
  debts: Debt[];
  /** What is still owed in this section. */
  total: number;
}

/**
 * Open debts as two sections, receivables ("Phải thu") then payables ("Phải trả"), each with its own total and the
 * earliest due first (R7-android-07).
 */
export function debtSections(debts: readonly Debt[]): DebtSection[] {
  const open = openDebts(debts);
  return (['AR', 'AP'] as const).map((kind) => {
    const owed = open.filter((debt) => debt.kind === kind);
    return { kind, debts: owed, total: owed.reduce((sum, debt) => sum + debt.remaining, 0) };
  });
}
