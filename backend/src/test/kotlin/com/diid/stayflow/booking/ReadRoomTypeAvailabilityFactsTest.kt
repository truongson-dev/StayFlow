package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingAccommodations
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingIdentity
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStaySchedule
import com.diid.stayflow.booking.application.port.outbound.BookingStayTimes
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.ReadRoomTypeAvailabilityFactsService
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.RoomTypeClaim
import com.diid.stayflow.booking.domain.model.StayWindow
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset

class ReadRoomTypeAvailabilityFactsTest {
    private val arrival = LocalDate.parse("2026-10-13")
    private val departure = arrival.plusDays(2)
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val now = Instant.parse("2026-10-12T03:00:00Z")
    private val times = BookingStayTimes(LocalTime.of(15, 0), LocalTime.of(11, 0))
    private val from = arrival.atTime(times.checkIn).atZone(zone).toInstant()
    private val until = departure.atTime(times.checkOut).atZone(zone).toInstant()
    private val bookings = mock(BookingRepository::class.java)
    private val catalog = mock(BookingRoomCatalog::class.java)
    private val identity = mock(BookingIdentity::class.java)
    private val schedule = mock(BookingStaySchedule::class.java)
    private val work =
        object : BookingUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    @Test fun `counts subtract unassigned claims and independent QR stays but never count a booking-owned stay twice`() {
        val claim = RoomTypeClaim("row-1", from, until, false)
        val windows = listOf(StayWindow("qr-1", "r2", from, until), StayWindow("owned-1", "r1", from, until))
        `when`(bookings.ownedStays("hotel-a", listOf("qr-1", "owned-1"))).thenReturn(setOf("owned-1"))
        val service = service(claims = listOf(claim), windows = windows, rooms = (1..4).map(::room))

        assertEquals(2, service.execute("hotel-a", arrival, departure)!!.single().availableCount)
        verify(bookings).typeClaims("hotel-a", "standard", from, until, null, now)
        verifyNoInteractions(identity)
    }

    @Test fun `inactive and maintenance rooms reduce capacity and overbooking never exposes a negative count`() {
        val rooms = listOf(room(1), room(2).copy(isActive = false), room(3).copy(statusCode = "MAINTENANCE"))
        val claims = (1..3).map { RoomTypeClaim("row-$it", from, until, false) }

        assertEquals(0, service(claims = claims, rooms = rooms).execute("hotel-a", arrival, departure)!!.single().availableCount)
    }

    @Test fun `successive bookings consume peak capacity rather than summing every overlapping booking`() {
        val split =
            arrival
                .plusDays(1)
                .atTime(12, 0)
                .atZone(zone)
                .toInstant()
        val claims = listOf(RoomTypeClaim("first", from, split, false), RoomTypeClaim("second", split, until, false))

        assertEquals(2, service(claims = claims).execute("hotel-a", arrival, departure)!!.single().availableCount)
    }

    @Test fun `an overdue in-house booking still consumes inventory throughout the future stay`() {
        val claim = RoomTypeClaim("overstay", now.minusSeconds(172800), now.minusSeconds(3600), true)

        assertEquals(2, service(claims = listOf(claim)).execute("hotel-a", arrival, departure)!!.single().availableCount)
    }

    @Test fun `checkout and arrival boundaries do not overlap`() {
        val claims =
            listOf(
                RoomTypeClaim("leaves-at-arrival", from.minusSeconds(86400), from, false),
                RoomTypeClaim("arrives-at-departure", until, until.plusSeconds(86400), false),
            )

        assertEquals(3, service(claims = claims).execute("hotel-a", arrival, departure)!!.single().availableCount)
    }

    @Test fun `late arrival starts at now in the hotel zone even when UTC still names the previous date`() {
        val localNow = Instant.parse("2026-10-12T23:30:00Z")
        val localTimes = BookingStayTimes(LocalTime.of(1, 0), LocalTime.of(11, 0))
        `when`(schedule.read("hotel-a")).thenReturn(localTimes)
        val access = access(localNow, true)
        `when`(catalog.roomTypes("hotel-a")).thenReturn(listOf(type()))
        `when`(catalog.rooms("hotel-a", null)).thenReturn(listOf(room(1)))
        `when`(bookings.typeClaims("hotel-a", "standard", localNow, until, null, localNow)).thenReturn(emptyList())
        val service = ReadRoomTypeAvailabilityFactsService(work, access, catalog, checker(), schedule)

        assertEquals(1, service.execute("hotel-a", arrival, departure)!!.single().availableCount)
        verify(bookings).typeClaims("hotel-a", "standard", localNow, until, null, localNow)
    }

    @Test fun `external PMS returns unknown instead of making up future counts from synced room states`() {
        val service = ReadRoomTypeAvailabilityFactsService(work, access(now, false), catalog, checker(), schedule)

        assertNull(service.execute("hotel-a", arrival, departure))
        verifyNoInteractions(catalog, bookings, schedule, identity)
    }

    private fun service(
        claims: List<RoomTypeClaim> = emptyList(),
        windows: List<StayWindow> = emptyList(),
        rooms: List<BookableRoom> = (1..3).map(::room),
    ): ReadRoomTypeAvailabilityFactsService {
        `when`(catalog.rooms("hotel-a", null)).thenReturn(rooms)
        `when`(catalog.roomTypes("hotel-a")).thenReturn(listOf(type(), type().copy(id = "inactive", isActive = false)))
        `when`(schedule.read("hotel-a")).thenReturn(times)
        `when`(bookings.typeClaims("hotel-a", "standard", from, until, null, now)).thenReturn(claims)
        return ReadRoomTypeAvailabilityFactsService(work, access(now, true), catalog, checker(windows), schedule)
    }

    private fun checker(windows: List<StayWindow> = emptyList()) =
        RoomAvailabilityChecker(
            bookings,
            BookingStayWindows { hotel, _, _, end ->
                assertEquals("hotel-a", hotel)
                assertEquals(until, end)
                windows
            },
            BookingLocks { _, _ -> },
            catalog,
        )

    private fun access(
        at: Instant,
        native: Boolean,
    ) = BookingAccess(
        identity,
        mock(BookingAuthorization::class.java),
        BookingAccommodations {
            assertEquals("hotel-a", it)
            BookingAccommodation(it, zone, native)
        },
        Clock.fixed(at, ZoneOffset.UTC),
        { error("system fact reads do not authorize guest operations") },
    )

    private fun room(index: Int) = BookableRoom("r$index", "$index", "standard", true, "READY")

    private fun type() = BookableRoomType("standard", "STD", "Standard", 2, 1, true)
}
