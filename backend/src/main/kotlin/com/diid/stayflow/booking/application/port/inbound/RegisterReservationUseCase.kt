package com.diid.stayflow.booking.application.port.inbound
import com.diid.stayflow.booking.application.command.RegisterReservationCommand
import com.diid.stayflow.booking.application.result.RegisteredReservationResult

fun interface RegisterReservationUseCase {
    fun execute(command: RegisterReservationCommand): RegisteredReservationResult
}
