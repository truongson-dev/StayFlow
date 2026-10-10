package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.MoveBookingStayCommand
import com.diid.stayflow.booking.application.result.ReservationResult

/** Booking's room move: the stay continues in another room, without a permission check, inside the caller's transaction. */
fun interface MoveBookingStayUseCase {
    fun execute(command: MoveBookingStayCommand): ReservationResult
}
