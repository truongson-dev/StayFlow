package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.result.EinvoiceResult

/**
 * System port for booking, called after its checkout committed. Runs in its own transaction and is idempotent: it
 * returns the booking's existing invoice, or null when VAT is off, the booking has no folio or the folio total is not
 * positive. Failures throw `EinvoiceOperationException`; the caller logs them and never fails the checkout.
 */
fun interface CreateCheckoutDraftUseCase {
    fun execute(command: CreateCheckoutDraftCommand): List<EinvoiceResult>
}
