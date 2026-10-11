package com.diid.stayflow.booking.application.port.outbound

/** Registers and seats native walk-in occupants without inventing a booking. */
fun interface ReservationReceptionGuests {
    fun receive(
        accommodationId: String,
        reservationId: String,
        people: List<StayPerson>,
    ): List<StayIdentity>
}
