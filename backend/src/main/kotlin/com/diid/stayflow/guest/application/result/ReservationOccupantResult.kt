package com.diid.stayflow.guest.application.result

data class ReservationOccupantResult(
    val identityId: String,
    val guestId: String?,
    val reservationId: String,
    val ageGroup: String,
    val isPrimary: Boolean,
    val fullName: String?,
    /** The personal data was deleted: shown to every viewer, unlike [fullName], which needs permission. */
    val erased: Boolean = false,
)
