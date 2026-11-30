package com.diid.stayflow.finance.domain.model

/** Permission catalog codes the finance use cases and the staff lookups ask for. */
object FinancePermission {
    const val SHIFT_READ = "finance.cash_shift.read"
    const val SHIFT_OPEN = "finance.cash_shift.open"
    const val SHIFT_CLOSE = "finance.cash_shift.close"
    const val ENTRY_READ = "finance.cash_entry.read"
    const val ENTRY_CREATE = "finance.cash_entry.create"
    const val ENTRY_VOID = "finance.cash_entry.void"
    const val DEBT_READ = "finance.debt.read"
    const val DEBT_CREATE = "finance.debt.create"
    const val DEBT_UPDATE = "finance.debt.update"
    const val DEBT_SETTLE = "finance.debt.settle"
}
