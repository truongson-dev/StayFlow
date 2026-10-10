package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ReverseBookingStayCommand

/**
 * Booking's reversed check-in: the stay ends and its room is given back, without a permission check, inside the caller's
 * transaction; answers how many open tasks of the stay were withdrawn.
 */
fun interface ReverseBookingStayUseCase {
    fun execute(command: ReverseBookingStayCommand): Int
}
