package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent

interface ReservationCheckoutIntents {
    fun find(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutIntent?

    fun findAll(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<ReservationCheckoutIntent>

    fun save(intent: ReservationCheckoutIntent)
}
