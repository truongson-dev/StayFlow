package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.booking.application.port.outbound.BookingGuestMail
import com.diid.stayflow.booking.application.port.outbound.BookingGuestNoticeFailures
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import java.time.ZoneId

/**
 * Who hears about a booking, decided in one place: the guest that made it, and only when an email is on record. A guest
 * with no email is skipped silently. Only the desk's confirm and cancel actions tell the guest; a hold that expires, a
 * no-show and an automatic job do not. A notice that cannot be prepared never undoes the booking change.
 */
class BookingGuestNotices(
    private val contacts: BookingGuestContacts,
    private val mail: BookingGuestMail,
    private val failures: BookingGuestNoticeFailures,
) {
    fun confirmed(
        scope: BookingScope,
        booking: Booking,
    ) = tell(scope, booking) { to, zone -> mail.confirmed(to, booking, zone) }

    /**
     * A booking the desk created already CONFIRMED is confirmed to its guest like a held one, but only when the guest arrives
     * after today in the hotel's time zone: a guest arriving today is at the desk and needs no mail. A booking created as a
     * HOLD says nothing until it is confirmed.
     */
    fun created(
        scope: BookingScope,
        booking: Booking,
    ) {
        if (booking.status != BookingStatus.CONFIRMED) return
        if (!scope.accommodation.dateOf(booking.checkInAt).isAfter(scope.accommodation.today(scope.now))) return
        confirmed(scope, booking)
    }

    fun cancelled(
        scope: BookingScope,
        booking: Booking,
    ) = tell(scope, booking) { to, zone -> mail.cancelled(to, booking, zone) }

    private fun tell(
        scope: BookingScope,
        booking: Booking,
        send: (BookingGuestContact, ZoneId) -> Unit,
    ) {
        if (booking.source in OTA_CHANNELS) return
        try {
            contacts.contact(scope.id, booking.bookerGuestId)?.let { send(it, scope.accommodation.zone) }
        } catch (_: RuntimeException) {
            failures.report(booking.id)
        }
    }

    private companion object {
        /** A channel confirms its own guests; whether StayFlow also mails them is not decided, so it mails none. */
        val OTA_CHANNELS = setOf(BookingSource.AGODA, BookingSource.BOOKING_COM, BookingSource.OTA_OTHER)
    }
}
