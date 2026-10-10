package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class OpenedProcessCaseResponse(
    val processId: String,
    val version: Int,
    val caseId: String,
    val openedAt: Instant,
    val created: Boolean,
)

data class RecordedProcessStepResponse(
    val processId: String,
    val caseId: String,
    val clientSeq: Long,
    val applied: Boolean,
)

data class AbandonedGuestCheckoutAttemptResponse(
    val processId: String,
    val caseId: String,
    val abandoned: Boolean,
)
