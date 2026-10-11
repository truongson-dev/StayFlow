package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioQuery

class ReadFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val receivables: BillingReceivables,
    private val accounts: ReservationFolios,
) : ReadFolioUseCase {
    override fun execute(query: FolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, BillingPermission.FOLIO_READ)
                val states = ledger.states(scope.id, query.bookingId, lock = true)
                states.bookingResult().copy(
                    settledReceivableRefundSources = states.flatMap { it.receivableRefundSources(receivables) },
                    pendingCashAmount = states.sumOf { accounts.pendingCash(it) },
                )
            }
        }
}
