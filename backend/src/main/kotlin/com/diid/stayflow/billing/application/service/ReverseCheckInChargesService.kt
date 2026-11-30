package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReverseCheckInChargesCommand
import com.diid.stayflow.billing.application.port.inbound.ReverseCheckInChargesUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.ReversedCheckInChargesResult
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy

/**
 * A reversed check-in (OPERA Cloud Reverse Check In, only while nothing was posted since the check-in): under the folio
 * lock, [BillingPolicy.checkInReversal] decides from every line and money move; an open folio then loses the room's own
 * early check-in surcharge. A booking without a folio has nothing to reverse.
 */
class ReverseCheckInChargesService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val policy: BillingPolicy,
    private val accounts: ReservationFolios,
    private val chargeScopes: BookingChargeScopes,
) : ReverseCheckInChargesUseCase {
    override fun execute(command: ReverseCheckInChargesCommand) =
        billingOperation {
            work.execute {
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val booked = ledger.folios(scope.id, command.bookingId, lock = true).map(ledger::state)
                if (booked.isEmpty()) return@execute ReversedCheckInChargesResult(0, 0, 0)
                val ownership = chargeScopes.read(booked, command.bookingId)
                // A move between folios is no money event: only real payments block.
                val reversal =
                    policy.checkInReversal(
                        booked.flatMap { it.charges }.filterNot(ownership::foreignConsumption),
                        booked.flatMap { it.payments },
                        command.bookingRoomId,
                        command.checkedInAt,
                    )
                if (!reversal.blocked) {
                    booked.filter { state -> state.charges.any { it.id in reversal.removed } }.forEach { state ->
                        state.folio.requireOpen()
                        accounts.requireInvoiceChanges(state, state.charges.filter { it.id !in reversal.removed })
                        folios.deleteChargesById(scope.id, state.folio.id, reversal.removed.intersect(state.charges.map { it.id }.toSet()))
                    }
                }
                ReversedCheckInChargesResult(reversal.postedCharges, reversal.payments, reversal.reversed)
            }
        }
}
