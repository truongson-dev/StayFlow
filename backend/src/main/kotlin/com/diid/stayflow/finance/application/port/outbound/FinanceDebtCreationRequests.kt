package com.diid.stayflow.finance.application.port.outbound

import com.diid.stayflow.finance.domain.model.CashIdempotency

/** Durable request identity; stored atomically with the financial document. */
data class FinanceDebtCreationRequestsRecord(
    val idempotency: CashIdempotency,
    val debtId: String,
)

interface FinanceDebtCreationRequests {
    fun find(
        accommodationId: String,
        key: String,
    ): FinanceDebtCreationRequestsRecord?

    fun insert(
        accommodationId: String,
        request: FinanceDebtCreationRequestsRecord,
    )
}
