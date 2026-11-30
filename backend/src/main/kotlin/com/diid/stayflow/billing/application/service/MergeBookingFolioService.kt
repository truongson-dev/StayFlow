package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.MergeBookingFolioCommand
import com.diid.stayflow.billing.application.port.inbound.MergeBookingFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.FolioTransfer
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import java.util.UUID

/**
 * Puts a split group back on the folio that holds its payments once its only check-in is reversed, so a new QR can choose
 * again. Transfers are never erased: each move back is a new row. The emptied folios close at zero and leave every read.
 */
class MergeBookingFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val transfers: FolioTransferRepository,
) : MergeBookingFolioUseCase {
    override fun execute(command: MergeBookingFolioCommand) =
        billingOperation {
            work.execute<Unit> {
                val scope = access.system(command.accommodationId, write = true)
                val booked = ledger.folios(scope.id, command.bookingId, lock = true).map(ledger::state)
                if (booked.size < 2) return@execute
                val keeper = booked.firstOrNull { it.payments.isNotEmpty() } ?: booked.first()
                val before = booked.bookingBalance()
                booked.filter { it.folio.id != keeper.folio.id }.forEach { state ->
                    check(state.funds.all { it.kind == PaymentKind.PAYMENT && it.folioId != state.folio.id }) {
                        "A reversible check-in leaves no real money on a split folio"
                    }
                    folios.moveCharges(scope.id, state.charges.map { it.id }.toSet(), keeper.folio.id)
                    members.members(scope.id, state.folio.id).forEach {
                        members.move(scope.id, it.reservationId, it.kind, keeper.folio.id)
                    }
                    state.funds.forEach { fund ->
                        transfers.insert(
                            FolioTransfer(
                                UUID.randomUUID().toString(),
                                scope.id,
                                command.bookingId,
                                fund.id,
                                state.folio.id,
                                keeper.folio.id,
                                fund.amount,
                                scope.now,
                            ),
                        )
                    }
                    folios.retire(state.folio, keeper.folio, scope.now)
                }
                val after = ledger.states(scope.id, command.bookingId).bookingBalance()
                check(after.total == before.total && after.paid == before.paid) { "A folio merge changed the booking's money" }
            }
        }
}
