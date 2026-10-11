package com.diid.stayflow.finance.application.result

import java.time.Instant
import java.time.LocalDate

data class FinancePageResult<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class FinanceActorResult(
    val type: String,
    val id: String,
)

/** `expectedCash` is live for an open shift and frozen at close; `overdue` marks a shift still open after its business date's cash day closed. */
data class CashShiftResult(
    val id: String,
    val businessDate: LocalDate,
    val sequence: Int,
    val modeAtOpen: String,
    val status: String,
    val openingCash: Long,
    val cashIn: Long,
    val cashOut: Long,
    val entryCount: Int,
    val expectedCash: Long,
    val countedCash: Long?,
    val variance: Long?,
    val countedDenominations: Map<String, Int>?,
    val closeMethod: String?,
    val openNote: String?,
    val handoverNote: String?,
    val openedBy: FinanceActorResult,
    val closedBy: FinanceActorResult?,
    val openedAt: Instant,
    val closedAt: Instant?,
    val overdue: Boolean,
)

data class CurrentCashShiftResult(
    val mode: String,
    val businessDate: LocalDate,
    val shift: CashShiftResult?,
)

data class CashEntryResult(
    val id: String,
    val shiftId: String?,
    val businessDate: LocalDate,
    val direction: String,
    val group: String,
    val amount: Long,
    val method: String,
    val refType: String?,
    val refId: String?,
    val note: String?,
    val status: String,
    val voidReason: String?,
    val voidedAt: Instant?,
    val voidedBy: FinanceActorResult?,
    val voidOfId: String?,
    val createdBy: FinanceActorResult?,
    val createdAt: Instant,
)

data class VoidCashEntryResult(
    val voided: CashEntryResult,
    val reversal: CashEntryResult,
)

data class CashGroupTotalResult(
    val group: String,
    val direction: String,
    val amount: Long,
)

data class CashShiftCloserResult(
    val staffId: String,
    val expectedEndAt: Instant,
)

data class CashMethodTotalResult(
    val method: String,
    val direction: String,
    val amount: Long,
)

/** Same-date void/reversal pairs are omitted; cross-date corrections retain movements in their own periods. */
data class CashSummaryResult(
    val totalIn: Long,
    val totalOut: Long,
    val net: Long,
    val byGroup: List<CashGroupTotalResult>,
    val byMethod: List<CashMethodTotalResult>,
)

data class DebtResult(
    val id: String,
    val code: String,
    val kind: String,
    val supplierId: String?,
    val bookingId: String?,
    val sourceType: String?,
    val sourceId: String?,
    val partyName: String,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
    val total: Long,
    val settled: Long,
    val remaining: Long,
    val dueDate: LocalDate?,
    val status: String,
    val agingBucket: String,
    val note: String?,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class DebtKindSummaryResult(
    val kind: String,
    val totalRemaining: Long,
    /** Remaining balance per aging bucket `current` (not yet due), `1-30`, `31-60`, `61-90`, `90+` days overdue. */
    val buckets: Map<String, Long>,
)

data class DebtSummaryResult(
    val asOf: LocalDate,
    val items: List<DebtKindSummaryResult>,
)

data class DebtSettlementResult(
    val id: String,
    val debtId: String,
    val amount: Long,
    val method: String,
    val cashEntryId: String,
    val reference: String?,
    val note: String?,
    val createdBy: FinanceActorResult,
    val createdAt: Instant,
)

data class SettleDebtResult(
    val settlement: DebtSettlementResult,
    val debt: DebtResult,
)

data class ReceivableBalanceResult(
    val debtId: String,
    val partyName: String,
    val remaining: Long,
    val settled: Long,
)

data class RefundedReceivableResult(
    val debtId: String,
    val cashEntryId: String,
    val cashShiftId: String?,
)
