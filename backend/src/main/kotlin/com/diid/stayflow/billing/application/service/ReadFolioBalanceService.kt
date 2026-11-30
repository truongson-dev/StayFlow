package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadFolioBalanceUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioQuery

class ReadFolioBalanceService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
) : ReadFolioBalanceUseCase {
    override fun execute(query: FolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                ledger.states(scope.id, query.bookingId, lock = query.lock).bookingBalance()
            }
        }
}
