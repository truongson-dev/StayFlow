package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.UpdateBookingCommand
import com.diid.stayflow.booking.application.result.BookingEditPreviewResult

fun interface PreviewBookingUpdateUseCase {
    fun preview(command: UpdateBookingCommand): BookingEditPreviewResult
}
