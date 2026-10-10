package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.booking.application.port.outbound.BookingGuestMail
import com.diid.stayflow.booking.application.port.outbound.BookingGuestNoticeFailures
import com.diid.stayflow.booking.application.service.BookingGuestNotices
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.ZoneId

class BookingGuestNoticesTest {
    private val sent = mutableListOf<String>()
    private var contact: BookingGuestContact? = BookingGuestContact("Dũng", "guest@mail.test", "Sông Hàn")
    private var lookupFails = false
    private val asked = mutableListOf<String>()
    private val notices =
        BookingGuestNotices(
            BookingGuestContacts { hotel, guest ->
                asked += "$hotel/$guest"
                if (lookupFails) error("directory down")
                contact
            },
            object : BookingGuestMail {
                override fun confirmed(
                    to: BookingGuestContact,
                    booking: Booking,
                    zone: ZoneId,
                ) {
                    sent += "confirmed ${to.email} $zone"
                }

                override fun cancelled(
                    to: BookingGuestContact,
                    booking: Booking,
                    zone: ZoneId,
                ) {
                    sent += "cancelled ${to.email} $zone"
                }
            },
            BookingGuestNoticeFailures { },
        )

    // 23:00 on 14/11 in Vietnam, which is still 14/11 in UTC too.
    private val now = Instant.parse("2026-11-14T16:00:00Z")
    private val scope = BookingScope(BookingAccommodation("hotel", ZoneId.of("Asia/Ho_Chi_Minh"), true), null, now)

    private fun booking(
        status: BookingStatus = BookingStatus.CONFIRMED,
        checkIn: Instant = Instant.parse("2026-11-14T17:30:00Z"),
        source: BookingSource = BookingSource.DIRECT,
    ): Booking =
        mock(Booking::class.java).also {
            `when`(it.id).thenReturn("b-1")
            `when`(it.bookerGuestId).thenReturn("guest-1")
            `when`(it.status).thenReturn(status)
            `when`(it.checkInAt).thenReturn(checkIn)
            `when`(it.source).thenReturn(source)
        }

    private val booking = booking()

    @Test
    fun `confirming and cancelling mail the guest that made the booking in the hotel's time zone`() {
        notices.confirmed(scope, booking)
        notices.cancelled(scope, booking)
        assertEquals(listOf("confirmed guest@mail.test Asia/Ho_Chi_Minh", "cancelled guest@mail.test Asia/Ho_Chi_Minh"), sent)
        assertEquals(listOf("hotel/guest-1", "hotel/guest-1"), asked)
    }

    @Test
    fun `a guest with no email on record is skipped silently`() {
        contact = null
        notices.confirmed(scope, booking)
        notices.cancelled(scope, booking)
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `a failing lookup never undoes the booking change`() {
        lookupFails = true
        notices.confirmed(scope, booking)
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `a booking created confirmed for a later local day mails the guest, even when the day is still today in UTC`() {
        notices.created(scope, booking())
        assertEquals(listOf("confirmed guest@mail.test Asia/Ho_Chi_Minh"), sent)
    }

    @Test
    fun `a booking created confirmed for arrival today in the hotel's zone mails nobody`() {
        notices.created(scope, booking(checkIn = Instant.parse("2026-11-14T16:30:00Z")))
        notices.created(scope, booking(checkIn = now))
        assertTrue(sent.isEmpty())
        assertTrue(asked.isEmpty())
    }

    @Test
    fun `a booking created as a hold, with no email on record or from an OTA channel mails nobody`() {
        notices.created(scope, booking(status = BookingStatus.HOLD))
        notices.created(scope, booking(source = BookingSource.BOOKING_COM))
        contact = null
        notices.created(scope, booking())
        assertTrue(sent.isEmpty())
    }
}
