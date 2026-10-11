package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.SettleReservationCommand
import com.diid.stayflow.billing.application.port.inbound.ReadBookingFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.SettleReservationUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.query.ReservationFolioQuery
import com.diid.stayflow.billing.application.result.BookingFoliosResult

class ReadReservationFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val accounts: ReservationFolios,
    private val receivables: BillingReceivables,
) : ReadReservationFolioUseCase,
    ReadBookingFoliosUseCase {
    override fun execute(query: ReservationFolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, BillingPermission.FOLIO_READ)
                // Keep posted payments and pending service cash on the same side of a concurrent receipt.
                result(accounts.states(scope.id, query.reservationId, lock = true))
            }
        }

    override fun execute(query: FolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, BillingPermission.FOLIO_READ)
                result(ledger.states(scope.id, query.bookingId, lock = true))
            }
        }

    private fun result(states: List<FolioState>) =
        BookingFoliosResult(accounts.mode(states.first()).name, states.map { accounts.result(it, receivables) })
}

class SettleReservationService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
) : SettleReservationUseCase {
    override fun execute(command: SettleReservationCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                accounts.requireSettled(scope.id, command.reservationId)
            }
        }
}
