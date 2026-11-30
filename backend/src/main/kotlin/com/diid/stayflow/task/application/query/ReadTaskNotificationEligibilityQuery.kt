package com.diid.stayflow.task.application.query

data class ReadTaskNotificationEligibilityQuery(
    val accommodationId: String,
    val requestId: String,
    val staffId: String,
    val kind: String,
)
