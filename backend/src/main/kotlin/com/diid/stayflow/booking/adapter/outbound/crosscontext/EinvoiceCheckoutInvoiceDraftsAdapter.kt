package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.CheckoutInvoiceDrafts
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase

/** Einvoice's draft for a finalized checkout; einvoice runs it in its own transaction and returns any existing one. */
class EinvoiceCheckoutInvoiceDraftsAdapter(
    private val drafts: CreateCheckoutDraftUseCase,
    private val queue: QueueCheckoutDraftUseCase,
) : CheckoutInvoiceDrafts {
    override fun enqueue(
        accommodationId: String,
        bookingId: String,
        buyerName: String?,
    ) {
        queue.execute(CreateCheckoutDraftCommand(accommodationId, bookingId, buyerName))
    }

    override fun requestDraft(
        accommodationId: String,
        bookingId: String,
        buyerName: String?,
    ) {
        drafts.execute(CreateCheckoutDraftCommand(accommodationId, bookingId, buyerName))
    }
}
