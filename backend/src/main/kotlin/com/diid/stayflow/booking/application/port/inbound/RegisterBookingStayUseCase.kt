package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.RegisterBookingStayCommand
import com.diid.stayflow.booking.application.result.RegisteredReservationResult

/** Booking's check-in: RegisterReservation rules without a permission check, inside the caller's transaction. */
fun interface RegisterBookingStayUseCase {
    fun execute(command: RegisterBookingStayCommand): RegisteredReservationResult
}
