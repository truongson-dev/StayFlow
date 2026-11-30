package com.diid.stayflow.guest.application.command

data class AssignReservationPeopleCommand(
    val accommodationId: String,
    val bookingId: String?,
    val reservationId: String,
    val identityIds: List<String>,
)

data class ReleaseReservationPeopleCommand(
    val accommodationId: String,
    val reservationId: String,
)

data class ScheduleReservationPurgeCommand(
    val accommodationId: String,
    val reservationId: String,
    val bookerGuestId: String? = null,
)
