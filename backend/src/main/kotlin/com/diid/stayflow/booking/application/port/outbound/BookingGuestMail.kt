package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.Booking
import java.time.ZoneId

/** The guest who made a booking, as a mail needs them; [email] is a contact kept on the profile and is never logged. */
data class BookingGuestContact(
    val name: String,
    val email: String,
    val hotel: String,
)

fun interface BookingGuestContacts {
    /** Null when the guest has no email on record, or is unknown. */
    fun contact(
        accommodationId: String,
        guestId: String,
    ): BookingGuestContact?
}

/**
 * Tells the guest that made a booking what happened to it. Calls are made inside the caller's transaction and the mail
 * leaves only after it commits; a failed or unconfigured transport never fails the booking action.
 */
interface BookingGuestMail {
    /** A held booking was confirmed. */
    fun confirmed(
        to: BookingGuestContact,
        booking: Booking,
        zone: ZoneId,
    )

    /** A booking was cancelled at the desk. */
    fun cancelled(
        to: BookingGuestContact,
        booking: Booking,
        zone: ZoneId,
    )
}
