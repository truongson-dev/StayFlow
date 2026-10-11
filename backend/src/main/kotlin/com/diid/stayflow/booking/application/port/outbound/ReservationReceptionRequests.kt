package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingActorRef

data class ReservationReceptionRecord(
    val fingerprint: String,
    val reservationId: String,
)

interface ReservationReceptionRequests {
    fun find(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
    ): ReservationReceptionRecord?

    fun insert(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
        record: ReservationReceptionRecord,
    )
}
