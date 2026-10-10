package com.diid.stayflow.booking.application.port.inbound
import com.diid.stayflow.booking.application.command.UpdateReservationExpiryCommand
import com.diid.stayflow.booking.application.result.ReservationResult

fun interface UpdateReservationExpiryUseCase {
    fun execute(command: UpdateReservationExpiryCommand): ReservationResult
}
