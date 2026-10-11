package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class RejectedProcessEventResponse(
    val eventId: String,
    val processId: String,
    val processVersion: Int,
    val caseId: String,
    val elementId: String,
    val failedAt: Instant,
    val failureReason: String?,
    val attemptCount: Int,
)
