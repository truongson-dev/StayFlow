package com.diid.stayflow.booking.application.port.inbound
import com.diid.stayflow.booking.application.command.GenerateReservationQrCommand
import com.diid.stayflow.booking.application.result.GuestCredentialResult

fun interface GenerateReservationQrUseCase {
    fun execute(command: GenerateReservationQrCommand): GuestCredentialResult
}
