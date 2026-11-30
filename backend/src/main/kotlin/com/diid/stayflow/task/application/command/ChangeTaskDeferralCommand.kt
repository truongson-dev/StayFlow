package com.diid.stayflow.task.application.command

import java.time.Instant

/** null until resumes the existing task. A reason is required for either staff action. */
data class ChangeTaskDeferralCommand(
    val accommodationId: String,
    val taskId: String,
    val until: Instant?,
    val expectedUpdatedAt: Instant,
    val reason: String,
)
