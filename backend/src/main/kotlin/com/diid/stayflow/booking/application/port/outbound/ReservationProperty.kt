package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationRoom

interface ReservationProperty {
    fun accommodation(
        id: String,
        lock: Boolean = false,
    ): ReservationAccommodation?

    fun room(
        accommodationId: String,
        roomId: String,
        lock: Boolean = false,
    ): ReservationRoom?
}
