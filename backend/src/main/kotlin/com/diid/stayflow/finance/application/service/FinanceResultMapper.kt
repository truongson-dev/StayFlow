package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.result.CashEntryResult
import com.diid.stayflow.finance.application.result.CashShiftResult
import com.diid.stayflow.finance.application.result.DebtResult
import com.diid.stayflow.finance.application.result.DebtSettlementResult
import com.diid.stayflow.finance.application.result.FinanceActorResult
import com.diid.stayflow.finance.application.result.FinancePageResult
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtSettlement
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.FinanceSlice
import java.time.LocalDate

internal fun FinanceActorRef.result() = FinanceActorResult(type, id)

internal fun <T, R> FinanceSlice<T>.result(transform: (T) -> R) = FinancePageResult(items.map(transform), page, size, hasNext)

internal fun CashShift.result(
    tally: CashTally,
    cashDate: LocalDate,
) = CashShiftResult(
    id,
    businessDate,
    sequence,
    modeAtOpen.name,
    status.name,
    openingCash,
    tally.cashIn,
    tally.cashOut,
    tally.entryCount,
    expectedCash ?: expected(tally),
    countedCash,
    variance,
    countedDenominations?.counts?.mapKeys { it.key.toString() },
    closeMethod?.name,
    openNote,
    handoverNote,
    openedBy.result(),
    closedBy?.result(),
    openedAt,
    closedAt,
    overdue(cashDate),
)

internal fun CashEntry.result() =
    CashEntryResult(
        id,
        shiftId,
        businessDate,
        direction.name,
        group.name,
        amount,
        method.name,
        ref?.type?.name,
        ref?.id,
        note,
        status.name,
        voidReason,
        voidedAt,
        voidedBy?.result(),
        voidOfId,
        createdBy?.result(),
        createdAt,
    )

internal fun Debt.result(today: LocalDate) =
    DebtResult(
        id,
        code,
        kind.name,
        supplierId,
        bookingId,
        source?.type,
        source?.id,
        partyName,
        contact.name,
        contact.phone,
        contact.email,
        total,
        settled,
        remaining,
        dueDate,
        status.name,
        aging(today).label,
        note,
        version,
        createdAt,
        updatedAt,
    )

internal fun DebtSettlement.result() =
    DebtSettlementResult(id, debtId, amount, method.name, cashEntryId, reference, note, createdBy.result(), createdAt)
