package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.LockStayOperationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStay
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.domain.model.BookingStatus
import com.diid.stayflow.inventory.domain.model.InventoryBooking

/**
 * The access window of a guest token's stay, its room and the booking holding it; a stay of another accommodation has
 * no booking here.
 */
class BookingInventoryGuestStaysAdapter(
    private val reservations: ReadReservationAccessUseCase,
    private val bookings: ReadReservationBookingUseCase,
    private val stays: ReadStayForBillingUseCase,
    private val locks: LockStayOperationsUseCase,
) : InventoryGuestStays {
    override fun lock(
        accommodationId: String,
        reservationId: String,
    ): InventoryGuestStay? =
        inventoryContext {
            locks.reservation(accommodationId, reservationId)
            find(accommodationId, reservationId)
        }

    override fun find(
        accommodationId: String,
        reservationId: String,
    ): InventoryGuestStay? =
        inventoryContext {
            reservations.execute(reservationId)?.let { access ->
                InventoryGuestStay(
                    access.expiresAt,
                    bookings.execute(accommodationId, reservationId)?.let {
                        InventoryBooking(it.id, it.code, BookingStatus.valueOf(it.status))
                    },
                    access.roomId,
                    stays.execute(accommodationId, reservationId)?.status == "IN_HOUSE",
                )
            }
        }
}
