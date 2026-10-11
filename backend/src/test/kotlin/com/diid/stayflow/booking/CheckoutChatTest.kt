package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutChatStaff
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.CheckoutChatService
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutConversation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.CheckoutConversations
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CheckoutChatTest {
    private val now = Instant.parse("2026-10-14T04:00:00Z")
    private var actor = BookingActor("STAFF", "desk-a", "hotel")
    private var active = true
    private var room =
        BookingRoom(
            "stay",
            "hotel",
            "booking",
            "type",
            "room",
            RatePlan.DAY,
            0,
            0,
            BookingRoomStatus.IN_HOUSE,
            "stay",
            now,
            null,
            now,
            now,
            checkoutRequestedAt = now,
        )
    private val records = mutableListOf<CheckoutConversation>()
    private val bookings =
        mock(BookingRepository::class.java).also {
            `when`(it.find("hotel", "booking", true)).thenReturn(mock(Booking::class.java))
            `when`(it.rooms("hotel", listOf("booking"))).thenAnswer { listOf(room) }
            `when`(it.findStayRoom("hotel", "stay")).thenAnswer { room }
        }
    private val channels = mutableListOf<String>()
    private val service =
        CheckoutChatService(
            object : BookingUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
            BookingAccess(
                { actor },
                object : BookingAuthorization {
                    override fun require(
                        actor: BookingActor,
                        accommodationId: String,
                        permission: String,
                    ) {
                        if (actor.accommodationId != accommodationId || actor.type != "STAFF") {
                            com.diid.stayflow.booking.domain.exception
                                .forbidden()
                        }
                    }

                    override fun allows(
                        actor: BookingActor,
                        accommodationId: String,
                        permission: String,
                    ) = actor.accommodationId == accommodationId
                },
                { BookingAccommodation(it, ZoneOffset.UTC, true) },
                Clock.fixed(now, ZoneOffset.UTC),
                { assertEquals("hotel", it) },
            ),
            bookings,
            object : CheckoutConversations {
                override fun find(
                    accommodationId: String,
                    reservationId: String,
                    requestedAt: Instant,
                ) = records.singleOrNull {
                    it.accommodationId == accommodationId && it.reservationId == reservationId &&
                        it.requestedAt == requestedAt
                }

                override fun findChannel(
                    accommodationId: String,
                    channelId: String,
                ) = records.singleOrNull { it.accommodationId == accommodationId && it.channelId == channelId }

                override fun insert(conversation: CheckoutConversation) {
                    records += conversation
                }
            },
            { id, _, _ ->
                channels += id
                id
            },
            { _, id -> CheckoutChatStaff(id, "Reception", active) },
            audit =
                com.diid.stayflow.booking.application.port.outbound
                    .BookingAudit { },
            reservations = mock(com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository::class.java),
            intents = mock(com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents::class.java),
            desk = mock(com.diid.stayflow.booking.application.service.ManagedReservationDesk::class.java),
        )

    @Test fun `explicit claim is idempotent and a competing receptionist cannot take ownership`() {
        assertNull(service.read("hotel", "booking", "stay"))
        val claimed = service.claim("hotel", "booking", "stay")
        assertEquals(claimed, service.claim("hotel", "booking", "stay"))
        actor = actor.copy(id = "desk-b")
        assertThrows(BookingOperationException::class.java) { service.claim("hotel", "booking", "stay") }
        assertEquals(1, channels.size)
        assertEquals("desk-a", service.execute(claimed.channelId, "hotel")!!.receptionistStaffId)
        verify(bookings, times(3)).find("hotel", "booking", true)
    }

    @Test fun `cancel and replacement preserve readonly old channel with a new claim generation`() {
        val first = service.claim("hotel", "booking", "stay")
        room = room.copy(checkoutRequestedAt = null)
        assertNull(service.read("hotel", "booking", "stay"))
        assertTrue(service.execute(first.channelId, "hotel")!!.readOnly)
        assertThrows(BookingOperationException::class.java) { service.claim("hotel", "booking", "stay") }
        room = room.copy(checkoutRequestedAt = now.plusSeconds(1))
        val second = service.claim("hotel", "booking", "stay")
        assertNotEquals(first.channelId, second.channelId)
        assertTrue(service.execute(first.channelId, "hotel")!!.readOnly)
        assertFalse(second.readOnly)
        room = room.copy(status = BookingRoomStatus.CHECKED_OUT)
        assertTrue(service.execute(second.channelId, "hotel")!!.readOnly)
    }

    @Test fun `foreign tenant room guest and inactive staff cannot claim or inspect foreign context`() {
        assertThrows(BookingOperationException::class.java) { service.claim("other", "booking", "stay") }
        assertThrows(BookingOperationException::class.java) { service.claim("hotel", "booking", "other") }
        active = false
        assertThrows(BookingOperationException::class.java) { service.claim("hotel", "booking", "stay") }
        active = true
        val claimed = service.claim("hotel", "booking", "stay")
        assertNull(service.execute(claimed.channelId, "other"))
        actor = BookingActor("GUEST", "stay", "hotel")
        assertThrows(BookingOperationException::class.java) { service.claim("hotel", "booking", "stay") }
        assertEquals(1, channels.size)
    }
}
