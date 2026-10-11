package com.diid.stayflow.booking.domain.model

/** Facts Reservation needs; external lifecycle names and entities remain in consuming adapters. */
data class ReservationAccommodation(
    val id: String,
    val available: Boolean,
    /** StayFlow is the accommodation's PMS: every stay there comes from a booking check-in (decision K3). */
    val nativePms: Boolean = false,
)

data class ReservationRoom(
    val id: String,
    val accommodationId: String,
    val available: Boolean,
)
