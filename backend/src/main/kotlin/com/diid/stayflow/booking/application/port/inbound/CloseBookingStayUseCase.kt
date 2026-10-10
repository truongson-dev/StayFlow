package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.CloseBookingStayCommand

/** Booking's check-out: CloseReservation effects without a permission check, inside the caller's transaction. */
fun interface CloseBookingStayUseCase {
    fun execute(command: CloseBookingStayCommand)
}
