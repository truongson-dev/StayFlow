package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashEntryByIdempotencyKeyUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashEntryByIdempotencyKeyQuery
import com.diid.stayflow.finance.application.result.IdempotentCashEntryResult
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository

class ReadCashEntryByIdempotencyKeyService(
    private val work: FinanceUnitOfWork,
    private val entries: CashEntryRepository,
) : ReadCashEntryByIdempotencyKeyUseCase {
    override fun execute(query: CashEntryByIdempotencyKeyQuery) =
        financeOperation {
            work.execute {
                entries.findByIdempotencyKey(query.accommodationId, query.idempotencyKey)?.let { entry ->
                    entry.idempotency?.let {
                        IdempotentCashEntryResult(entry.id, entry.ref?.type?.name, entry.ref?.id, it.fingerprint)
                    }
                }
            }
        }
}
