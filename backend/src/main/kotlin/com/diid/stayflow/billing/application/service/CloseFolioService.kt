package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository

class CloseFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val closure: FolioClosure,
) : CloseFolioUseCase {
    override fun execute(command: CloseFolioCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                ledger
                    .states(scope.id, command.bookingId, lock = true)
                    .map { state ->
                        // Decided on the locked folio: a payment, refund or charge racing check-out leaves it open.
                        if (state.folio.status == FolioStatus.OPEN &&
                            (state.balance.balance != 0L || !closure.canClose(state, departingBookingId = command.bookingId))
                        ) {
                            return@map state
                        }
                        val closed = state.folio.close(state.balance, scope.now)
                        if (closed != state.folio) folios.update(closed)
                        state.with(folio = closed)
                    }.bookingBalance()
            }
        }
}
