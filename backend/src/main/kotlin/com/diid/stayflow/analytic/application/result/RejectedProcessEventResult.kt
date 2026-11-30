package com.diid.stayflow.analytic.application.result

import java.time.Instant

data class RejectedProcessEventResult(
    val eventId: String,
    val processId: String,
    val processVersion: Int,
    val caseId: String,
    val elementId: String,
    val failedAt: Instant,
    val failureReason: String?,
    val attemptCount: Int,
)
