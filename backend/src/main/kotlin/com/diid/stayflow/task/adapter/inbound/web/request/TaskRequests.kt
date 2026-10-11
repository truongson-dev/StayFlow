package com.diid.stayflow.task.adapter.inbound.web.request

import com.fasterxml.jackson.annotation.JsonProperty
import java.time.Instant

data class CreateTaskRequest(
    val category: String,
    val content: String,
    val roomId: String? = null,
    // Deprecated and ignored: analytic resolves the process and its version from [caseId]; kept so older clients still parse.
    val processId: String? = null,
    val processVersion: Int? = null,
    val caseId: String? = null,
)

data class TaskDeferralRequest(
    @param:JsonProperty(value = "until", required = true) val until: Instant?,
    val expectedUpdatedAt: Instant,
    val reason: String,
)

data class AssignTaskRequest(
    val staffId: String,
)
