package com.diid.stayflow.task.application.result

import java.time.Instant

data class CheckoutInspectionTaskResult(
    val taskId: String,
)

data class TaskOutcomeResult(
    val taskId: String,
    val category: String,
    val status: String,
    val completedAt: Instant?,
    val completedByStaffId: String? = null,
)
