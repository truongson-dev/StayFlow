package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.command.BookingRoomInput
import com.diid.stayflow.booking.application.command.CreateBookingCommand
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRecord
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRequests
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContact
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.booking.application.port.outbound.BookingGuestMail
import com.diid.stayflow.booking.application.port.outbound.BookingGuestNoticeFailures
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.BookingDesk
import com.diid.stayflow.booking.application.service.BookingGuestNotices
import com.diid.stayflow.booking.application.service.BookingPermission
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.BookingViews
import com.diid.stayflow.booking.application.service.CreateBookingService
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.shared.testing.anyValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.ZoneId

/**
 * Proves `POST /bookings` mails the booker through the real [BookingGuestNotices] and that a replayed submission mails
 * nobody again. The desk, the views and the repository are stand-ins: only who is mailed is under test.
 */
class CreateBookingGuestMailTest {
    private val sent = mutableListOf<String>()
    private var email: String? = "guest@mail.test"
    private val stored = mutableMapOf<String, BookingCreationRecord>()
    private var created = 0

    // 23:00 on 14/11 in Vietnam.
    private val now = Instant.parse("2026-11-14T16:00:00Z")
    private val scope =
        BookingScope(BookingAccommodation("hotel", ZoneId.of("Asia/Ho_Chi_Minh"), true), BookingActorRef("OWNER", "owner"), now)
    private val confirmedBooking = booking()

    private val access =
        mock(BookingAccess::class.java).also {
            `when`(it.require("hotel", BookingPermission.BOOKING_CREATE, write = true)).thenReturn(scope)
        }
    private val desk =
        mock(BookingDesk::class.java).also {
            `when`(it.open(anyValue(BookingScope::class.java), anyValue(), org.mockito.ArgumentMatchers.anyBoolean())).thenAnswer {
                created++
                "b-$created"
            }
        }
    private val views =
        mock(BookingViews::class.java).also {
            `when`(it.detail(anyValue(BookingScope::class.java), anyValue())).thenReturn(mock(BookingDetailResult::class.java))
        }
    private val bookings =
        mock(BookingRepository::class.java).also {
            `when`(it.find("hotel", "b-1", false)).thenReturn(confirmedBooking)
        }
    private val requests =
        object : BookingCreationRequests {
            override fun find(
                accommodationId: String,
                actor: BookingActorRef,
                key: String,
            ) = stored["$accommodationId/${actor.id}/$key"]

            override fun insert(
                accommodationId: String,
                actor: BookingActorRef,
                key: String,
                record: BookingCreationRecord,
            ) {
                stored["$accommodationId/${actor.id}/$key"] = record
            }
        }
    private val notices =
        BookingGuestNotices(
            BookingGuestContacts { _, _ -> email?.let { BookingGuestContact("Dũng", it, "Sông Hàn") } },
            object : BookingGuestMail {
                override fun confirmed(
                    to: BookingGuestContact,
                    booking: Booking,
                    zone: ZoneId,
                ) {
                    sent += "confirmed ${to.email}"
                }

                override fun cancelled(
                    to: BookingGuestContact,
                    booking: Booking,
                    zone: ZoneId,
                ) {
                    sent += "cancelled ${to.email}"
                }
            },
            BookingGuestNoticeFailures { },
        )
    private val service =
        CreateBookingService(
            object : BookingUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
            access,
            desk,
            views,
            requests,
            BookingLocks { _, _ -> },
            bookings,
            notices,
        )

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

    private fun command(key: String = "key-1") =
        CreateBookingCommand(
            accommodationId = "hotel",
            bookerGuestId = "guest-1",
            booker = null,
            checkIn = Instant.parse("2026-11-14T17:30:00Z"),
            checkOut = Instant.parse("2026-11-15T05:00:00Z"),
            source = "DIRECT",
            rooms = listOf(BookingRoomInput("type", null, null)),
            voucherCode = null,
            status = "CONFIRMED",
            note = null,
            idempotencyKey = key,
        )

    @Test
    fun `a desk booking created confirmed for a later local day mails the booker once`() {
        service.execute(command())
        assertEquals(listOf("confirmed guest@mail.test"), sent)
    }

    @Test
    fun `replaying the same create request returns the first booking and mails nobody again`() {
        service.execute(command())
        service.execute(command())
        assertEquals(1, created, "the replay opens no second booking")
        assertEquals(listOf("confirmed guest@mail.test"), sent)
        verify(bookings, org.mockito.Mockito.times(1)).find("hotel", "b-1", false)
    }

    @Test
    fun `a different submission key is a new booking and is mailed on its own`() {
        service.execute(command("key-1"))
        `when`(bookings.find("hotel", "b-2", false)).thenReturn(confirmedBooking)
        service.execute(command("key-2"))
        assertEquals(2, created)
        assertEquals(2, sent.size)
    }

    @Test
    fun `a booker with no email on record is not mailed`() {
        email = null
        service.execute(command())
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `a booking created as a hold is not mailed`() {
        val hold = booking(status = BookingStatus.HOLD)
        `when`(bookings.find("hotel", "b-1", false)).thenReturn(hold)
        service.execute(command().copy(status = "HOLD"))
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `a booking that arrives today in the hotel's zone is not mailed`() {
        // 16:30 UTC is 23:30 on 14/11 in Vietnam: the same local day as now.
        val today = booking(checkIn = Instant.parse("2026-11-14T16:30:00Z"))
        `when`(bookings.find("hotel", "b-1", false)).thenReturn(today)
        service.execute(command())
        assertTrue(sent.isEmpty())
    }

    @ParameterizedTest
    @EnumSource(value = BookingSource::class, names = ["AGODA", "BOOKING_COM", "OTA_OTHER"])
    fun `a booking from an OTA channel mails nobody`(source: BookingSource) {
        val fromChannel = booking(source = source)
        `when`(bookings.find("hotel", "b-1", false)).thenReturn(fromChannel)
        service.execute(command().copy(source = source.name))
        assertTrue(sent.isEmpty(), "$source")
    }

    @ParameterizedTest
    @EnumSource(value = BookingSource::class, mode = EnumSource.Mode.EXCLUDE, names = ["AGODA", "BOOKING_COM", "OTA_OTHER"])
    fun `a booking from any other channel mails the booker`(source: BookingSource) {
        val fromChannel = booking(source = source)
        `when`(bookings.find("hotel", "b-1", false)).thenReturn(fromChannel)
        service.execute(command().copy(source = source.name))
        assertEquals(listOf("confirmed guest@mail.test"), sent, "$source")
    }

    @Test
    fun `a refused submission mails nobody and opens no booking`() {
        val failure = runCatching { service.execute(command(key = "")) }.exceptionOrNull()
        assertTrue(failure != null)
        assertTrue(sent.isEmpty())
        verify(desk, never()).open(anyValue(BookingScope::class.java), anyValue(), org.mockito.ArgumentMatchers.anyBoolean())
    }
}
