package com.diid.stayflow.einvoice.application.port.outbound

/** The Owner of a hotel as an e-invoice notice needs to address them; never logged. */
data class EinvoiceOwnerContact(
    val name: String,
    val email: String,
    val hotel: String,
)

/** Finds who owns a hotel, in the caller's transaction. */
fun interface EinvoiceOwners {
    fun contact(accommodationId: String): EinvoiceOwnerContact?
}

/**
 * Tells an Owner an e-invoice failed. The production adapter queues the mail until the caller's transaction commits, so a
 * rolled-back change tells nobody.
 */
fun interface EinvoiceFailureMail {
    fun failed(
        to: EinvoiceOwnerContact,
        invoiceCode: String,
        buyer: String,
        total: Long,
    )
}
