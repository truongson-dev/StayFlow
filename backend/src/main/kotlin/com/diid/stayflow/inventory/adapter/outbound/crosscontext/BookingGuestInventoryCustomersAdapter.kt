package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.query.ReservationRevenueAccountsQuery
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomer
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomers
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderStay
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase

/** Booking supplies each booking's code and booker; Guest only the booker's full name, never the rest of the profile. */
class BookingGuestInventoryCustomersAdapter(
    private val bookings: ReadBookingFactsUseCase,
    private val guests: ReadGuestSummariesUseCase,
    private val stayFacts: ReadStayForBillingUseCase,
    private val reservationAccess: ReadReservationAccessUseCase,
    private val revenueAccounts: ReadReservationRevenueAccountsUseCase,
    private val rooms: ReadRoomContextUseCase,
) : InventoryOrderCustomers {
    override fun of(
        accommodationId: String,
        bookingIds: Set<String>,
    ): Map<String, InventoryOrderCustomer> =
        inventoryContext {
            if (bookingIds.isEmpty()) return@inventoryContext emptyMap()
            val facts = bookingIds.chunked(BOOKING_FACTS_LIMIT).flatMap { bookings.execute(BookingFactsQuery(accommodationId, it.toSet())) }
            val names =
                guests
                    .execute(accommodationId, facts.map { it.bookerGuestId }.toSet())
                    .filter { it.fullName.isNotBlank() }
                    .associate { it.id to it.fullName.trim() }
            facts.associate { it.id to InventoryOrderCustomer(it.code, names[it.bookerGuestId]) }
        }

    override fun stays(
        accommodationId: String,
        reservationIds: Set<String>,
    ): Map<String, InventoryOrderStay> =
        inventoryContext {
            if (reservationIds.isEmpty()) return@inventoryContext emptyMap()
            val facts = reservationIds.mapNotNull { stayFacts.execute(accommodationId, it) }
            if (facts.isEmpty()) return@inventoryContext emptyMap()
            val people =
                facts
                    .map { it.id }
                    .chunked(BOOKING_FACTS_LIMIT)
                    .flatMap {
                        revenueAccounts.execute(ReservationRevenueAccountsQuery(accommodationId, it.toSet()))
                    }.associateBy { it.reservationId }
            val names =
                guests
                    .execute(accommodationId, people.values.mapNotNull { it.primaryGuestId }.toSet())
                    .filter { it.fullName.isNotBlank() }
                    .associate { it.id to it.fullName.trim() }
            facts.associate { stay ->
                val room =
                    reservationAccess
                        .execute(stay.id)
                        ?.roomId
                        ?.let(rooms::execute)
                        ?.takeIf { it.accommodationId == accommodationId }
                stay.id to InventoryOrderStay(stay.code, room?.code, names[people[stay.id]?.primaryGuestId])
            }
        }

    private companion object {
        /** [ReadBookingFactsUseCase] reads at most this many bookings per call. */
        const val BOOKING_FACTS_LIMIT = 500
    }
}
