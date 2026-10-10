package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolioMissing
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork

/**
 * Own transaction (REQUIRES_NEW): a failure here never rolls back the checkout that called it. A booking without a
 * folio is no invoice, recognised only after the rolled-back transaction ended; so is a plan without e-invoicing.
 */
class CreateCheckoutDraftService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val drafts: EinvoiceDrafts,
    private val ledger: EinvoiceLedger,
    private val queue: CheckoutDraftQueue,
) : CreateCheckoutDraftUseCase {
    override fun execute(command: CreateCheckoutDraftCommand) =
        einvoiceOperation {
            try {
                work.executeNew {
                    val scope = access.automaticDraft(command.accommodationId) ?: return@executeNew emptyList()
                    val capturedVat = command.capturedVat ?: queue.capturedVat(command.accommodationId, command.bookingId)
                    drafts.checkout(scope, command.bookingId, command.buyerName, capturedVat).map(ledger::result)
                }
            } catch (_: EinvoiceFolioMissing) {
                emptyList()
            }
        }
}
