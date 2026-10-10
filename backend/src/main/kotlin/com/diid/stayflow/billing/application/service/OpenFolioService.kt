package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.util.UUID

class OpenFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val locks: BillingLocks,
) : OpenFolioUseCase {
    override fun execute(command: OpenFolioCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                if (command.bookingId.isBlank()) invalidField("bookingId", "bookingId is required")
                locks.acquire(scope.id, "billing:booking-folio:${command.bookingId}")
                if (folios.forBooking(scope.id, command.bookingId).isEmpty()) {
                    folios.insert(Folio.open(UUID.randomUUID().toString(), scope.id, command.bookingId, scope.now))
                }
                ledger.states(scope.id, command.bookingId).bookingBalance()
            }
        }
}
