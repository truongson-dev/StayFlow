package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.LockStayOperationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryBookings
import com.diid.stayflow.inventory.domain.model.BookingStatus
import com.diid.stayflow.inventory.domain.model.InventoryBooking

class BookingInventoryAdapter(
    private val bookings: ReadBookingForBillingUseCase,
    private val locks: LockStayOperationsUseCase,
) : InventoryBookings {
    override fun lock(
        accommodationId: String,
        bookingId: String,
    ): InventoryBooking? =
        inventoryContext {
            locks.booking(accommodationId, bookingId)
            find(accommodationId, bookingId)
        }

    override fun find(
        accommodationId: String,
        bookingId: String,
    ): InventoryBooking? =
        inventoryContext {
            bookings.execute(accommodationId, bookingId)?.let { InventoryBooking(it.id, it.code, BookingStatus.valueOf(it.status)) }
        }
}
