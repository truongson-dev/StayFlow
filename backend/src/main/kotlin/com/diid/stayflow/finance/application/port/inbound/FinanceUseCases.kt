package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.CloseCashShiftCommand
import com.diid.stayflow.finance.application.command.CreateCashEntryCommand
import com.diid.stayflow.finance.application.command.CreateDebtCommand
import com.diid.stayflow.finance.application.command.OpenCashShiftCommand
import com.diid.stayflow.finance.application.command.SettleDebtCommand
import com.diid.stayflow.finance.application.command.UpdateDebtCommand
import com.diid.stayflow.finance.application.command.VoidCashEntryCommand
import com.diid.stayflow.finance.application.command.VoidDebtCommand
import com.diid.stayflow.finance.application.query.CashShiftQuery
import com.diid.stayflow.finance.application.query.CashSummaryQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListCashEntriesQuery
import com.diid.stayflow.finance.application.query.ListCashShiftsQuery
import com.diid.stayflow.finance.application.query.ListDebtsQuery
import com.diid.stayflow.finance.application.result.CashEntryResult
import com.diid.stayflow.finance.application.result.CashShiftCloserResult
import com.diid.stayflow.finance.application.result.CashShiftResult
import com.diid.stayflow.finance.application.result.CashSummaryResult
import com.diid.stayflow.finance.application.result.CurrentCashShiftResult
import com.diid.stayflow.finance.application.result.DebtResult
import com.diid.stayflow.finance.application.result.DebtSummaryResult
import com.diid.stayflow.finance.application.result.FinancePageResult
import com.diid.stayflow.finance.application.result.SettleDebtResult
import com.diid.stayflow.finance.application.result.VoidCashEntryResult

// Actor-facing use cases: each resolves the current identity and authorizes it for the accommodation.

fun interface ListCashShiftsUseCase {
    fun execute(query: ListCashShiftsQuery): FinancePageResult<CashShiftResult>
}

fun interface ReadCurrentCashShiftUseCase {
    fun execute(query: FinanceScopeQuery): CurrentCashShiftResult
}

/** Staff on a live work shift who may close a cash shift: the client decides whether anyone covers the end of its own. */
fun interface ReadCashShiftClosersOnDutyUseCase {
    fun execute(query: FinanceScopeQuery): List<CashShiftCloserResult>
}

fun interface ReadCashShiftUseCase {
    fun execute(query: CashShiftQuery): CashShiftResult
}

fun interface OpenCashShiftUseCase {
    fun execute(command: OpenCashShiftCommand): CashShiftResult
}

fun interface CloseCashShiftUseCase {
    fun execute(command: CloseCashShiftCommand): CashShiftResult
}

fun interface ListCashEntriesUseCase {
    fun execute(query: ListCashEntriesQuery): FinancePageResult<CashEntryResult>
}

fun interface SummarizeCashEntriesUseCase {
    fun execute(query: CashSummaryQuery): CashSummaryResult
}

fun interface CreateCashEntryUseCase {
    fun execute(command: CreateCashEntryCommand): CashEntryResult
}

fun interface VoidCashEntryUseCase {
    fun execute(command: VoidCashEntryCommand): VoidCashEntryResult
}

fun interface ListDebtsUseCase {
    fun execute(query: ListDebtsQuery): FinancePageResult<DebtResult>
}

fun interface SummarizeDebtsUseCase {
    fun execute(query: FinanceScopeQuery): DebtSummaryResult
}

fun interface CreateDebtUseCase {
    fun execute(command: CreateDebtCommand): DebtResult
}

fun interface UpdateDebtUseCase {
    fun execute(command: UpdateDebtCommand): DebtResult
}

fun interface VoidDebtUseCase {
    fun execute(command: VoidDebtCommand): DebtResult
}

fun interface SettleDebtUseCase {
    fun execute(command: SettleDebtCommand): SettleDebtResult
}
