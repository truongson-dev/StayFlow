package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.BookingFailureKind
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.StayWindow
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.Mockito.mock
import java.time.Instant
import java.time.ZoneOffset

/** B43: error params stay flat, so the unavailable reasons travel as one comma-separated string. */
class RoomAvailabilityCheckerTest {
    private val now = Instant.parse("2026-10-03T03:00:00Z")
    private val stay = StayInterval(Instant.parse("2026-10-04T07:00:00Z"), Instant.parse("2026-10-05T05:00:00Z"))
    private val scope = BookingScope(BookingAccommodation("acc-1", ZoneOffset.ofHours(7), native = true), null, now)

    @Test fun `an unavailable room names every reason in one comma-separated param`() {
        val guestStay = BookingStayWindows { _, _, _, _ -> listOf(StayWindow("res-1", "r101", null, stay.to)) }
        val room = BookableRoom("r101", "101", "type-1", isActive = false, statusCode = "MAINTENANCE")

        val failure = assertThrows<BookingFailure> { checker(guestStay).requireAvailable(scope, stay, listOf(room)) }

        assertEquals("BOOKING_ROOM_NOT_AVAILABLE", failure.code)
        assertEquals(BookingFailureKind.CONFLICT, failure.kind)
        assertEquals(mapOf("roomId" to "r101", "reasons" to "INACTIVE,MAINTENANCE,RESERVATION_STAY"), failure.params)
    }

    @Test fun `a single reason is sent without a separator`() {
        val room = BookableRoom("r102", "102", "type-1", isActive = true, statusCode = "MAINTENANCE")

        val failure = assertThrows<BookingFailure> { checker().requireAvailable(scope, stay, listOf(room)) }

        assertEquals("MAINTENANCE", failure.params["reasons"])
    }

    private fun checker(stays: BookingStayWindows = BookingStayWindows { _, _, _, _ -> emptyList() }) =
        RoomAvailabilityChecker(
            mock(BookingRepository::class.java),
            stays,
            BookingLocks { _, _ -> },
            mock(BookingRoomCatalog::class.java),
        )
}
