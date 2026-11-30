package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.ReservationCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.QueueReservationCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceJob
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceQueue
import java.time.Clock

/**
 * Enqueue is atomic with checkout; the durable worker handles draft creation after commit. A departure can close folios of
 * its whole group, so every closed folio of the booking is queued; a draft already made stays the folio's one invoice.
 */
class QueueReservationCheckoutDraftService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val scopes: EinvoiceFinancialScopes,
    private val queue: ReservationInvoiceQueue,
    private val policies: EinvoicePolicies,
    private val clock: Clock,
) : QueueReservationCheckoutDraftUseCase {
    override fun execute(command: ReservationCheckoutDraftCommand) =
        einvoiceOperation {
            work.execute enqueue@{
                // A plan without e-invoicing makes no draft, so nothing is queued.
                val scope = access.automaticDraft(command.accommodationId) ?: return@enqueue
                val settings = policies.read(scope.id)
                val own = scopes.forReservation(scope.id, command.reservationId)
                val group = own.firstNotNullOfOrNull { it.bookingId }?.let { scopes.ofBooking(scope.id, it) } ?: own
                group.filter { it.checkoutComplete }.forEach { financial ->
                    queue.enqueue(
                        ReservationInvoiceJob(
                            scope.id,
                            financial.folioId,
                            command.buyerName,
                            CheckoutDraftVat(settings.vatPercent.takeIf { settings.vatEnabled }),
                        ),
                        clock.instant(),
                    )
                }
            }
        }
}
