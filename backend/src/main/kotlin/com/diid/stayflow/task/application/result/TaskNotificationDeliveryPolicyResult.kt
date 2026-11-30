package com.diid.stayflow.task.application.result

import java.time.Instant

data class TaskNotificationDeliveryPolicyResult(
    val eligible: Boolean,
    val expiresAt: Instant?,
)
