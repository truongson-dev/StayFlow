package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.CashEntryByIdempotencyKeyQuery
import com.diid.stayflow.finance.application.result.IdempotentCashEntryResult

/** System read for owners that record cash under a client retry key; null when the key is unused. Joins the caller's transaction. */
fun interface ReadCashEntryByIdempotencyKeyUseCase {
    fun execute(query: CashEntryByIdempotencyKeyQuery): IdempotentCashEntryResult?
}
