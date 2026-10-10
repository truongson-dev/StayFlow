package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.einvoice.application.command.ReservationCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.QueueReservationCheckoutDraftUseCase

class EinvoiceReservationCheckoutAdapter(
    private val invoices: QueueReservationCheckoutDraftUseCase,
) : ReservationCheckoutInvoices {
    override fun queue(
        accommodationId: String,
        reservationId: String,
        buyerName: String?,
    ) {
        bookingContext { invoices.execute(ReservationCheckoutDraftCommand(accommodationId, reservationId, buyerName)) }
    }
}
