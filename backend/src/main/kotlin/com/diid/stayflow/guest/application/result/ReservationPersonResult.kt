package com.diid.stayflow.guest.application.result

data class ReservationPersonResult(
    val identityId: String,
    val guestId: String?,
    val reservationId: String,
    val ageGroup: String,
    val isPrimary: Boolean,
    /** The person's personal data was deleted. */
    val erased: Boolean = false,
)
