package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.FinishGroupFoliosCommand
import com.diid.stayflow.billing.application.command.SettleReservationCommand
import com.diid.stayflow.billing.application.port.inbound.CheckReservationSettlementUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishGroupFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishReservationFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository

class CheckReservationSettlementService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
) : CheckReservationSettlementUseCase {
    override fun execute(command: SettleReservationCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                accounts.check(scope.id, command.reservationId)
            }
        }
}

class FinishReservationFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
    private val folios: FolioRepository,
    private val closure: FolioClosure,
    private val group: FinishGroupFoliosService,
) : FinishReservationFolioUseCase {
    override fun execute(command: SettleReservationCommand) =
        billingOperation {
            work.execute<Unit> {
                val scope = access.system(command.accommodationId, write = true)
                val departing = accounts.states(scope.id, command.reservationId, lock = true)
                departing.filter { it.folio.status == FolioStatus.OPEN }.forEach { state ->
                    if (closure.canClose(state)) folios.update(state.folio.close(state.balance, scope.now))
                }
                departing.firstNotNullOfOrNull { it.folio.bookingId }?.let { group.closeLeftovers(scope, it) }
            }
        }
}

/** Once nobody stays on any folio of a group, what nobody departs from closes if it came out even. */
class FinishGroupFoliosService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val closure: FolioClosure,
) : FinishGroupFoliosUseCase {
    override fun execute(command: FinishGroupFoliosCommand) =
        billingOperation {
            work.execute<Unit> { closeLeftovers(access.system(command.accommodationId, write = true), command.bookingId) }
        }

    internal fun closeLeftovers(
        scope: BillingScope,
        bookingId: String,
    ) {
        if (!closure.groupGone(ledger.folios(scope.id, bookingId))) return
        ledger.states(scope.id, bookingId, lock = true).filter(closure::settledLeftover).forEach { state ->
            folios.update(state.folio.close(state.balance, scope.now))
        }
    }
}
