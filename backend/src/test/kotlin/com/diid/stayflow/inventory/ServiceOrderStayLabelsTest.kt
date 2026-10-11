package com.diid.stayflow.inventory

import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.booking.application.query.ReservationRevenueAccountsQuery
import com.diid.stayflow.booking.application.result.ReservationAccessResult
import com.diid.stayflow.booking.application.result.ReservationRevenueAccountResult
import com.diid.stayflow.booking.application.result.StayForBillingResult
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.result.GuestSummaryResult
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BookingGuestInventoryCustomersAdapter
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomer
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomers
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderStay
import com.diid.stayflow.inventory.application.service.InventoryScope
import com.diid.stayflow.inventory.application.service.ServiceOrderViews
import com.diid.stayflow.inventory.domain.model.InventoryAccommodation
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.OrderItem
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.property.application.result.RoomContextResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.ZoneOffset

class ServiceOrderStayLabelsTest {
    private val bookings = mock(ReadBookingFactsUseCase::class.java)
    private val guests = mock(ReadGuestSummariesUseCase::class.java)
    private val facts = mock(ReadStayForBillingUseCase::class.java)
    private val access = mock(ReadReservationAccessUseCase::class.java)
    private val accounts = mock(ReadReservationRevenueAccountsUseCase::class.java)
    private val rooms = mock(ReadRoomContextUseCase::class.java)
    private val adapter = BookingGuestInventoryCustomersAdapter(bookings, guests, facts, access, accounts, rooms)

    @Test fun `native stay labels survive checkout without a Booking`() {
        `when`(facts.execute("hotel", "stay")).thenReturn(StayForBillingResult("stay", null, "STAY0108", "CHECKED_OUT", "WALKIN"))
        `when`(accounts.execute(ReservationRevenueAccountsQuery("hotel", setOf("stay"))))
            .thenReturn(listOf(ReservationRevenueAccountResult("stay", "CHECKED_OUT", "WALKIN", "guest", 1)))
        `when`(
            guests.execute("hotel", setOf("guest")),
        ).thenReturn(listOf(GuestSummaryResult("guest", "G1", "  Lê An  ", null, null, null, emptyList(), true)))
        `when`(access.execute("stay")).thenReturn(ReservationAccessResult("room", Instant.EPOCH))
        `when`(rooms.execute("room")).thenReturn(RoomContextResult("room", "hotel", true, "108"))
        val result = adapter.stays("hotel", setOf("stay")).getValue("stay")
        assertEquals("STAY0108", result.code)
        assertEquals("108", result.roomCode)
        assertEquals("Lê An", result.guestName)
        verifyNoInteractions(bookings)
    }

    @Test fun `unknown tenant stay cannot expose unscoped room access or guest data`() {
        `when`(facts.execute("hotel", "foreign")).thenReturn(null)
        assertTrue(adapter.stays("hotel", setOf("foreign")).isEmpty())
        verifyNoInteractions(access, rooms, bookings)
    }

    @Test fun `room returned from another tenant is never labelled`() {
        `when`(facts.execute("hotel", "stay")).thenReturn(StayForBillingResult("stay", null, "STAY0108", "IN_HOUSE", "WALKIN"))
        `when`(accounts.execute(ReservationRevenueAccountsQuery("hotel", setOf("stay")))).thenReturn(emptyList())
        `when`(guests.execute("hotel", emptySet())).thenReturn(emptyList())
        `when`(access.execute("stay")).thenReturn(ReservationAccessResult("foreign-room", Instant.MAX))
        `when`(rooms.execute("foreign-room")).thenReturn(RoomContextResult("foreign-room", "other-hotel", true, "SECRET"))
        val result = adapter.stays("hotel", setOf("stay")).getValue("stay")
        assertNull(result.roomCode)
        assertNull(result.guestName)
        assertEquals("STAY0108", result.code)
    }

    @Test fun `order view exposes native stay labels while retaining its null Booking`() {
        val now = Instant.EPOCH
        val order =
            ServiceOrder(
                id = "order",
                accommodationId = "hotel",
                code = "SO1",
                type = OrderType.FNB,
                bookingId = null,
                customerName = null,
                status = OrderStatus.NEW,
                total = 10,
                paymentMethod = null,
                cashEntryId = null,
                note = null,
                servedAt = null,
                cancelledAt = null,
                cancelReason = null,
                version = 0,
                items = listOf(OrderItem("line", "hotel", "order", "item", "Water", 1, 10, 10, false, now)),
                createdBy = InventoryActorRef("STAFF", "staff"),
                createdAt = now,
                updatedAt = now,
                chargedReservationId = "stay",
            )
        val customers =
            object : InventoryOrderCustomers {
                override fun of(
                    accommodationId: String,
                    bookingIds: Set<String>,
                ) = emptyMap<String, InventoryOrderCustomer>()

                override fun stays(
                    accommodationId: String,
                    reservationIds: Set<String>,
                ): Map<String, InventoryOrderStay> {
                    assertEquals("hotel", accommodationId)
                    assertEquals(setOf("stay"), reservationIds)
                    return mapOf("stay" to InventoryOrderStay("STAY0108", "108", "Lê An"))
                }
            }
        val scope =
            InventoryScope(
                InventoryAccommodation("hotel", ZoneOffset.UTC, true),
                null,
                now,
            )
        val result = ServiceOrderViews(customers).result(scope, order)
        assertNull(result.bookingId)
        assertNull(result.bookingCode)
        assertEquals("stay", result.reservationId)
        assertEquals("STAY0108", result.reservationCode)
        assertEquals("108", result.roomCode)
        assertEquals("Lê An", result.guestName)
    }
}
