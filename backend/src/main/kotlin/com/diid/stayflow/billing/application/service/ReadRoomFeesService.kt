package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.RoomFeesQuery
import com.diid.stayflow.billing.application.port.inbound.ReadRoomFeesUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.service.BillingPolicy

class ReadRoomFeesService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val policy: BillingPolicy,
    private val chargeScopes: BookingChargeScopes,
    private val accounts: ReservationFolios,
) : ReadRoomFeesUseCase {
    override fun execute(query: RoomFeesQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val states = ledger.states(scope.id, query.bookingId, lock = true)
                val ownership = chargeScopes.read(states, query.bookingId)
                // A room keeps from the folio that takes its stay money; money on another room's folio is out of its reach.
                query.rooms.keys
                    .groupBy { accounts.covering(states, it) }
                    .flatMap { (state, rooms) ->
                        val others = state.charges.filterNot { ownership.price(it) || ownership.priceAdjustment(it) }
                        val remaining = if (accounts.heldForOthers(state, rooms.toSet())) query.remaining else 0
                        policy.roomFees(others, state.funds, query.rooms.filterKeys(rooms::contains), remaining).toList()
                    }.toMap()
            }
        }
}
