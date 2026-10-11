package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReadBookingEinvoiceIssuedUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository

/** A draft still follows the folio, so only an invoice past [EinvoiceStatus.DRAFT] and not cancelled counts. */
class ReadBookingEinvoiceIssuedService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
) : ReadBookingEinvoiceIssuedUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): Boolean =
        einvoiceOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                invoices.findActiveByBooking(scope.id, bookingId).any { it.status != EinvoiceStatus.DRAFT }
            }
        }
}
