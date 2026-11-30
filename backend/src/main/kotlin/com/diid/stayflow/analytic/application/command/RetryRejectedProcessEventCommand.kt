package com.diid.stayflow.analytic.application.command

import java.time.Instant

data class RetryRejectedProcessEventCommand(
    val accommodationId: String,
    val eventId: String,
    val expectedFailedAt: Instant,
    val reason: String,
)
