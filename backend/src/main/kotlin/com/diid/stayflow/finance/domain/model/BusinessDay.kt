package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.exception.invalid
import java.time.Instant
import java.time.LocalDate

/** One open accounting date or its immutable closing record; this is not another financial ledger. */
data class BusinessDay(
    val id: String,
    val accommodationId: String,
    val date: LocalDate,
    val openedAt: Instant,
    val closedAt: Instant? = null,
    val closedBy: FinanceActorRef? = null,
    val note: String? = null,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank()) invalid("Business day identifiers are required")
        if ((closedAt == null) != (closedBy == null)) invalid("Business day closing requires its author and time")
        if (closedAt != null && closedAt < openedAt) invalid("Business day cannot close before it opened")
    }

    fun close(
        actor: FinanceActorRef,
        now: Instant,
        reason: String?,
    ): BusinessDay {
        if (closedAt != null) conflict("Business day is already closed", "FINANCE_BUSINESS_DAY_CLOSED")
        return copy(closedAt = now, closedBy = actor, note = optionalText(reason, "note", FinanceTextLimits.NOTE))
    }
}
