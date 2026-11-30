package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.CheckoutReservationCommand
import com.diid.stayflow.booking.application.result.ReservationCheckoutResult

fun interface CheckoutReservationUseCase {
    fun execute(command: CheckoutReservationCommand): ReservationCheckoutResult
}
