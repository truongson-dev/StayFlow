package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents

class InMemoryCheckoutIntents : ReservationCheckoutIntents {
    val saved = linkedMapOf<String, ReservationCheckoutIntent>()

    override fun find(
        accommodationId: String,
        reservationId: String,
    ) = saved[reservationId]?.takeIf { it.accommodationId == accommodationId }

    override fun findAll(
        accommodationId: String,
        reservationIds: Collection<String>,
    ) = saved.values.filter { it.accommodationId == accommodationId && it.reservationId in reservationIds }

    override fun save(intent: ReservationCheckoutIntent) {
        saved[intent.reservationId] = intent
    }
}
