package com.diid.stayflow.analytic.adapter.inbound.web.request

data class ProcessCaseSubjectRequest(
    val type: String,
    val id: String,
)

data class OpenProcessCaseRequest(
    val processId: String,
    val subject: ProcessCaseSubjectRequest,
)

data class ProcessStepRequest(
    val processId: String,
    val elementId: String,
    val lifecycle: String,
    val next: String? = null,
    val clientSeq: Long? = null,
    val clientElapsedMs: Long? = null,
)

data class AbandonGuestCheckoutAttemptRequest(
    val processId: String,
    val reason: String,
    val clientElapsedMs: Long? = null,
)
