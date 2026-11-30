package com.diid.stayflow.booking.application.command

import java.time.Instant

/** Walk-in reception; a booking is deliberately absent. */
data class ReceiveReservationCommand(
    val accommodationId: String,
    val roomId: String,
    val checkOut: Instant,
    val ratePlan: String?,
    val people: List<CheckInPersonInput>,
    val checkinGroupCode: String? = null,
    val sharedFolioId: String? = null,
    val idempotencyKey: String,
    val applyEarlySurcharge: Boolean? = null,
)
