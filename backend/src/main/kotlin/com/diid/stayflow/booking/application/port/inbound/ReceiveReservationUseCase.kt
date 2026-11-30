package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ReceiveReservationCommand
import com.diid.stayflow.booking.application.result.ReceivedReservationResult

fun interface ReceiveReservationUseCase {
    fun execute(command: ReceiveReservationCommand): ReceivedReservationResult
}
