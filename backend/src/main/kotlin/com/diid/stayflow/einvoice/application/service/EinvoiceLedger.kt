package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBookings
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.result.EinvoiceResult
import com.diid.stayflow.einvoice.domain.exception.missing
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository

/** Loads invoices within one accommodation and resolves the booking codes their views show. */
class EinvoiceLedger(
    private val invoices: EinvoiceRepository,
    private val bookings: EinvoiceBookings,
    private val financialScopes: EinvoiceFinancialScopes,
) {
    fun require(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Einvoice {
        val initial = (if (id.isBlank()) null else invoices.find(accommodationId, id)) ?: missing()
        if (!lock) return initial
        // Every financial invoice mutation takes the folio advisory lock before its invoice row.
        // This is the same order as checkout draft creation and prevents an invoice/folio lock cycle.
        initial.folioId?.let { financialScopes.read(accommodationId, it) }
        return invoices.find(accommodationId, id, lock = true) ?: missing()
    }

    fun result(invoice: Einvoice) = invoice.result(bookingCode(invoice))

    fun results(list: List<Einvoice>): List<EinvoiceResult> {
        val codes =
            list
                .mapNotNull { it.bookingId }
                .distinct()
                .associateWith { bookings.find(list.first().accommodationId, it)?.code }
        return list.map { it.result(it.bookingId?.let(codes::get)) }
    }

    fun bookingCode(invoice: Einvoice): String? = invoice.bookingId?.let { bookings.find(invoice.accommodationId, it)?.code }
}
