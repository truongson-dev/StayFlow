package com.diid.stayflow.configuration.application.result

data class TaskSlaConfigurationResult(
    val reminderMinutes: Int,
    val escalationMinutes: Int,
    val reminderEnabled: Boolean,
    val processingReminderMinutes: Int = 30,
    val processingEscalationMinutes: Int = 60,
    val includeOffDutyManagers: Boolean = false,
)
