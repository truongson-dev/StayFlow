package com.diid.stayflow.billing.application.port.outbound

/** The guest who made a booking, as a refund notice needs them; [email] is kept on the guest profile and is never logged. */
data class BillingGuestContact(
    val name: String,
    val email: String,
    val hotel: String,
    val bookingCode: String,
)

fun interface BillingGuestContacts {
    /** Null when the booking is unknown or its guest has no email on record. */
    fun contact(
        accommodationId: String,
        bookingId: String,
    ): BillingGuestContact?
}

/**
 * Tells the guest that money was refunded to them. Calls are made inside the caller's transaction and the mail leaves
 * only after it commits; a failed or unconfigured transport never fails the refund.
 */
fun interface BillingRefundMail {
    fun refunded(
        to: BillingGuestContact,
        amount: Long,
    )
}
