package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ReceiveWalkInCommand
import com.diid.stayflow.booking.application.result.BookingDetailResult

interface ReceiveWalkInUseCase {
    fun execute(command: ReceiveWalkInCommand): BookingDetailResult
}
