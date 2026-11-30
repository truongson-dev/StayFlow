package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadFolioMovementsUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioMovementsQuery
import com.diid.stayflow.billing.application.result.FolioMovementsResult
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.exactAmount
import com.diid.stayflow.billing.domain.port.outbound.PaymentRepository

class ReadFolioMovementsService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val payments: PaymentRepository,
    private val accounts: ReservationFolios,
) : ReadFolioMovementsUseCase {
    override fun execute(query: FolioMovementsQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val sources =
                    if (query.reservationId != null) {
                        val states = accounts.states(scope.id, query.reservationId, lock = true)
                        if (query.bookingId != null &&
                            states.first().folio.bookingId != query.bookingId
                        ) {
                            missing("Reservation folio not found")
                        }
                        states.flatMap { it.funds }
                    } else {
                        val booked = query.bookingId?.let { ledger.folios(scope.id, it) }.orEmpty()
                        if (booked.isEmpty()) return@execute FolioMovementsResult(0, 0, 0, null)
                        payments.forFolios(scope.id, booked.map { it.id }.toSet())
                    }
                val moved = sources.filter { !it.paidAt.isBefore(query.since) }
                val (paid, refunds) = moved.partition { it.kind == PaymentKind.PAYMENT }
                val (transfers, collected) = paid.partition { it.method == PaymentMethod.DIRECT_BILL }
                FolioMovementsResult(
                    sum(collected),
                    sum(transfers),
                    sum(refunds),
                    moved.maxOfOrNull { it.paidAt },
                    moved.minOfOrNull { it.paidAt },
                )
            }
        }

    private fun sum(payments: List<Payment>) = exactAmount { payments.fold(0L) { total, payment -> Math.addExact(total, payment.amount) } }
}
