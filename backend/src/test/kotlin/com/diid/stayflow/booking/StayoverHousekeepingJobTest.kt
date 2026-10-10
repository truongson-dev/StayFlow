package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingCandidates
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingTasks
import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.HousekeepingStay
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.BookingJobRunner
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.ScheduleStayoverHousekeepingService
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class StayoverHousekeepingJobTest {
    private val now = Instant.parse("2026-10-12T04:00:00Z")
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val bookings = mock(BookingRepository::class.java)
    private val reservations = mock(ReservationRepository::class.java)
    private val access = mock(BookingAccess::class.java)
    private val tasks = mock(BookingHousekeepingTasks::class.java)
    private val failures = mock(BookingJobFailures::class.java)
    private val booking = mock(Booking::class.java)
    private val room = mock(BookingRoom::class.java)
    private val stay = mock(Reservation::class.java)
    private val work =
        object : BookingUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val candidates =
        BookingHousekeepingCandidates {
            _,
            _,
            _,
            ->
            listOf(BookingJobCandidate("booking", "hotel", now.minusSeconds(86400)))
        }
    private val service =
        ScheduleStayoverHousekeepingService(
            BookingJobRunner(work, failures, Clock.fixed(now, ZoneOffset.UTC)),
            candidates,
            access,
            bookings,
            reservations,
            tasks,
        )

    init {
        `when`(access.system("hotel", false)).thenReturn(BookingScope(BookingAccommodation("hotel", zone, true), null, now))
        `when`(bookings.find("hotel", "booking", true)).thenReturn(booking)
        `when`(booking.id).thenReturn("booking")
        `when`(booking.status).thenReturn(BookingStatus.CHECKED_IN)
        `when`(booking.checkOutAt).thenReturn(now.plusSeconds(172800))
        `when`(bookings.rooms("hotel", listOf("booking"))).thenReturn(listOf(room))
        `when`(room.id).thenReturn("stay")
        `when`(room.reservationId).thenReturn("stay")
        `when`(room.roomId).thenReturn("new-room")
        `when`(room.status).thenReturn(BookingRoomStatus.IN_HOUSE)
        `when`(reservations.find("stay", true)).thenReturn(stay)
        `when`(stay.id).thenReturn("stay")
        `when`(stay.accommodationId).thenReturn("hotel")
        `when`(stay.roomId).thenReturn("new-room")
        `when`(stay.startsAt).thenReturn(now.minusSeconds(60))
    }

    @Test fun `stale scan does not create work after checkout`() {
        `when`(booking.status).thenReturn(BookingStatus.CHECKED_OUT)
        assertEquals(0, service.execute())
        verify(bookings).find("hotel", "booking", true)
        verifyNoInteractions(tasks, reservations, failures)
    }

    @Test fun `whole booking checkout workflow suppresses scheduled work`() {
        `when`(bookings.findCheckout("hotel", "booking")).thenReturn(mock(BookingCheckout::class.java))
        assertEquals(0, service.execute())
        verifyNoInteractions(tasks, reservations, failures)
    }

    @Test fun `individual room checkout request suppresses its scheduled work`() {
        `when`(room.checkoutRequestedAt).thenReturn(now)
        assertEquals(0, service.execute())
        verifyNoInteractions(tasks, reservations, failures)
    }

    @Test fun `room move uses current room entry instead of old arrival`() {
        val fact = HousekeepingStay("hotel", "stay", "new-room", now.minusSeconds(60), now.plusSeconds(172800), zone)
        `when`(tasks.create(fact)).thenReturn(true)
        assertEquals(1, service.execute())
        verify(tasks).create(fact)
        verifyNoInteractions(failures)
    }

    @Test fun `foreign or stale reservation cannot leak into a hotel task`() {
        `when`(stay.accommodationId).thenReturn("foreign")
        assertEquals(0, service.execute())
        verifyNoInteractions(tasks, failures)
    }

    @Test fun `external PMS never generates native housekeeping`() {
        `when`(access.system("hotel", false)).thenReturn(BookingScope(BookingAccommodation("hotel", zone, false), null, now))
        assertEquals(0, service.execute())
        verifyNoInteractions(bookings, reservations, tasks, failures)
    }
}
