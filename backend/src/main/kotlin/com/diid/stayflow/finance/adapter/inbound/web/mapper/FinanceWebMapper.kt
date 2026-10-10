package com.diid.stayflow.finance.adapter.inbound.web.mapper

import com.diid.stayflow.finance.adapter.inbound.web.response.CashEntryResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CashGroupTotalResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CashMethodTotalResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CashShiftCloserResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CashShiftResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CashSummaryResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.CurrentCashShiftResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.DebtKindSummaryResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.DebtResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.DebtSettlementResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.DebtSummaryResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.FinanceActorResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.FinancePageResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.SettleDebtResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.VoidCashEntryResponse
import com.diid.stayflow.finance.application.result.CashEntryResult
import com.diid.stayflow.finance.application.result.CashShiftCloserResult
import com.diid.stayflow.finance.application.result.CashShiftResult
import com.diid.stayflow.finance.application.result.CashSummaryResult
import com.diid.stayflow.finance.application.result.CurrentCashShiftResult
import com.diid.stayflow.finance.application.result.DebtResult
import com.diid.stayflow.finance.application.result.DebtSettlementResult
import com.diid.stayflow.finance.application.result.DebtSummaryResult
import com.diid.stayflow.finance.application.result.FinanceActorResult
import com.diid.stayflow.finance.application.result.FinancePageResult
import com.diid.stayflow.finance.application.result.SettleDebtResult
import com.diid.stayflow.finance.application.result.VoidCashEntryResult

internal fun <T, R> FinancePageResult<T>.response(transform: (T) -> R) = FinancePageResponse(items.map(transform), page, size, hasNext)

internal fun FinanceActorResult.response() = FinanceActorResponse(type, id)

internal fun CashShiftResult.response() =
    CashShiftResponse(
        id,
        businessDate,
        sequence,
        modeAtOpen,
        status,
        openingCash,
        cashIn,
        cashOut,
        entryCount,
        expectedCash,
        countedCash,
        variance,
        countedDenominations,
        closeMethod,
        openNote,
        handoverNote,
        openedBy.response(),
        closedBy?.response(),
        openedAt,
        closedAt,
        overdue,
    )

internal fun CashShiftCloserResult.response() = CashShiftCloserResponse(staffId, expectedEndAt)

internal fun CurrentCashShiftResult.response() = CurrentCashShiftResponse(mode, businessDate, shift?.response())

internal fun CashEntryResult.response() =
    CashEntryResponse(
        id,
        shiftId,
        businessDate,
        direction,
        group,
        amount,
        method,
        refType,
        refId,
        note,
        status,
        voidReason,
        voidedAt,
        voidedBy?.response(),
        voidOfId,
        createdBy?.response(),
        createdAt,
    )

internal fun VoidCashEntryResult.response() = VoidCashEntryResponse(voided.response(), reversal.response())

internal fun CashSummaryResult.response() =
    CashSummaryResponse(
        totalIn,
        totalOut,
        net,
        byGroup.map { CashGroupTotalResponse(it.group, it.direction, it.amount) },
        byMethod.map { CashMethodTotalResponse(it.method, it.direction, it.amount) },
    )

internal fun DebtResult.response() =
    DebtResponse(
        id,
        code,
        kind,
        supplierId,
        bookingId,
        sourceType,
        sourceId,
        partyName,
        contactName,
        contactPhone,
        contactEmail,
        total,
        settled,
        remaining,
        dueDate,
        status,
        agingBucket,
        note,
        version,
        createdAt,
        updatedAt,
    )

internal fun DebtSummaryResult.response() =
    DebtSummaryResponse(asOf, items.map { DebtKindSummaryResponse(it.kind, it.totalRemaining, it.buckets) })

internal fun DebtSettlementResult.response() =
    DebtSettlementResponse(id, debtId, amount, method, cashEntryId, reference, note, createdBy.response(), createdAt)

internal fun SettleDebtResult.response() = SettleDebtResponse(settlement.response(), debt.response())
