package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadCheckoutSettlementsUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingStayStatuses
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.CheckoutSettlementsResult
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

class ReadCheckoutSettlementsService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val stays: BillingStayStatuses,
) : ReadCheckoutSettlementsUseCase {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ) = billingOperation {
        work.execute {
            val scope = access.system(accommodationId, write = false)
            val states = ledger.statesOf(scope.id, folios.forCheckout(scope.id, reservationIds, bookingIds))
            val linked = members.membersForFolios(scope.id, states.map { it.folio.id }.toSet())
            val rooms = linked.groupBy({ it.folioId }, { it.reservationId })
            val statuses = stays.read(scope.id, linked.map { it.reservationId }.toSet())
            val decisions =
                linked
                    .filter { it.reservationId in reservationIds }
                    .map { it.reservationId to it.folioId }
                    .distinct()
                    .groupBy({ it.first }, { it.second })
                    .mapValues { (room, covering) ->
                        states
                            .filter { it.folio.id in covering }
                            .map { state ->
                                settlementCheck(state, rooms[state.folio.id].orEmpty(), room) {
                                    statuses[it] ?: missing("Reservation not found")
                                }
                            }.nextToSettle()
                    }
            val bookingBalances =
                states
                    .filter { it.folio.bookingId in bookingIds }
                    .groupBy { requireNotNull(it.folio.bookingId) }
                    .mapValues { (_, booking) -> booking.bookingBalance().balance }
            CheckoutSettlementsResult(decisions, bookingBalances)
        }
    }
}
