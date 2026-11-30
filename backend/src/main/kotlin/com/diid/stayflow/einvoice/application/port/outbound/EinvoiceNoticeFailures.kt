package com.diid.stayflow.einvoice.application.port.outbound

fun interface EinvoiceNoticeFailures {
    /** Reports an Owner failure notice that could not be prepared; the invoice id only, never the Owner's contact. */
    fun report(invoiceId: String)
}
