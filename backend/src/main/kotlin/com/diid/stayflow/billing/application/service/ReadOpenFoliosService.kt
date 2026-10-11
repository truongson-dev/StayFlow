package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadOpenFoliosUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.OpenFolioResult
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

class ReadOpenFoliosService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val ledger: FolioLedger,
) : ReadOpenFoliosUseCase {
    override fun execute(accommodationId: String) =
        billingOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                folios.open(scope.id).map { folio ->
                    val state = ledger.state(folio)
                    OpenFolioResult(
                        folio.id,
                        folio.bookingId,
                        members.members(scope.id, folio.id).map { it.reservationId }.distinct(),
                        state.balance.paid,
                        state.balance.balance,
                    )
                }
            }
        }
}
