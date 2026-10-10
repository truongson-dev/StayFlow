package com.diid.stayflow.booking.application.port.inbound
import com.diid.stayflow.booking.application.command.CloseReservationCommand
import com.diid.stayflow.booking.application.result.ReservationResult

fun interface CloseReservationUseCase {
    fun execute(command: CloseReservationCommand): ReservationResult
}
