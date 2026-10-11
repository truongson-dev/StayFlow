package com.diid.stayflow.task.application.command

import java.time.Instant
import java.time.ZoneId

/** Booking owns the stay lock until this command's task and notifications commit. */
data class CreateScheduledHousekeepingCommand(
    val accommodationId: String,
    val reservationId: String,
    val roomId: String,
    val roomEnteredAt: Instant,
    val expectedCheckoutAt: Instant,
    val checkoutStarted: Boolean,
    val zone: ZoneId,
)
