package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingGuestCash
import com.diid.stayflow.booking.application.port.outbound.PendingGuestCash
import com.diid.stayflow.inventory.application.port.inbound.ReadPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.query.PendingGuestCashQuery

class InventoryBookingGuestCashAdapter(
    private val cash: ReadPendingGuestCashUseCase,
) : BookingGuestCash {
    override fun pending(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
    ) = bookingContext {
        cash.execute(PendingGuestCashQuery(accommodationId, bookingId, reservationId)).map { PendingGuestCash(it.staffName, it.amount) }
    }
}
