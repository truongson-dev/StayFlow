package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.AgeGroup

data class ReservationOccupant(
    val identityId: String,
    val guestId: String?,
    val reservationId: String,
    val ageGroup: AgeGroup,
    val isPrimary: Boolean,
    val fullName: String?,
    val erased: Boolean = false,
)

fun interface ReservationOccupants {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        includeNames: Boolean,
    ): List<ReservationOccupant>
}
