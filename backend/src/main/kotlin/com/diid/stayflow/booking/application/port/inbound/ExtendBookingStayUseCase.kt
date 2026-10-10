package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ExtendBookingStayCommand
import com.diid.stayflow.booking.application.result.ReservationResult

/** Booking's stay change: UpdateReservationExpiry rules without a permission check, inside the caller's transaction. */
fun interface ExtendBookingStayUseCase {
    fun execute(command: ExtendBookingStayCommand): ReservationResult
}
