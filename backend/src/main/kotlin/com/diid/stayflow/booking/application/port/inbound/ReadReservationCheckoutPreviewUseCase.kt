package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.ReservationCheckoutPreviewResult

interface ReadReservationCheckoutPreviewUseCase {
    fun preview(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult
}
