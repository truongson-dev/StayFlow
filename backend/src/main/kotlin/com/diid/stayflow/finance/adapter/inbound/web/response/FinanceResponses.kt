package com.diid.stayflow.finance.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate

data class FinancePageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class FinanceActorResponse(
    val type: String,
    val id: String,
)

data class CashShiftResponse(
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
    val openedBy: FinanceActorResponse,
    val closedBy: FinanceActorResponse?,
    val openedAt: Instant,
    val closedAt: Instant?,
    val overdue: Boolean,
)

data class CurrentCashShiftResponse(
    val mode: String,
    val businessDate: LocalDate,
    val shift: CashShiftResponse?,
)

data class CashShiftCloserResponse(
    val staffId: String,
    val expectedEndAt: Instant,
)

data class CashEntryResponse(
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
    val voidedBy: FinanceActorResponse?,
    val voidOfId: String?,
    val createdBy: FinanceActorResponse?,
    val createdAt: Instant,
)

data class VoidCashEntryResponse(
    val voided: CashEntryResponse,
    val reversal: CashEntryResponse,
)

data class CashGroupTotalResponse(
    val group: String,
    val direction: String,
    val amount: Long,
)

data class CashMethodTotalResponse(
    val method: String,
    val direction: String,
    val amount: Long,
)

data class CashSummaryResponse(
    val totalIn: Long,
    val totalOut: Long,
    val net: Long,
    val byGroup: List<CashGroupTotalResponse>,
    val byMethod: List<CashMethodTotalResponse>,
)

data class CashBusinessDateResponse(
    val businessDate: LocalDate,
)

data class DebtResponse(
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

data class DebtKindSummaryResponse(
    val kind: String,
    val totalRemaining: Long,
    val buckets: Map<String, Long>,
)

data class DebtSummaryResponse(
    val asOf: LocalDate,
    val items: List<DebtKindSummaryResponse>,
)

data class DebtSettlementResponse(
    val id: String,
    val debtId: String,
    val amount: Long,
    val method: String,
    val cashEntryId: String,
    val reference: String?,
    val note: String?,
    val createdBy: FinanceActorResponse,
    val createdAt: Instant,
)

data class SettleDebtResponse(
    val settlement: DebtSettlementResponse,
    val debt: DebtResponse,
)

/** Clients translate [code] with [params]; [message] is English developer text. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FinanceErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
