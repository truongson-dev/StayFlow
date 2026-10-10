package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid

/** Captured on first acceptance; policy edits apply only to work not accepted yet. */
data class TaskProcessingSlaValue(
    val reminderMinutes: Int,
    val escalationMinutes: Int,
) : BusinessPolicyValue {
    init {
        if (reminderMinutes !in 1..10_079 || escalationMinutes !in (reminderMinutes + 1)..10_080) {
            invalid("Require 0 < reminderMinutes < escalationMinutes <= 10080", "CONFIGURATION_SLA_INVALID")
        }
    }

    override val policyKey get() = BusinessPolicyKey.TASK_PROCESSING_SLA

    override fun fields(): Map<String, Any?> = linkedMapOf("reminderMinutes" to reminderMinutes, "escalationMinutes" to escalationMinutes)

    companion object {
        val DEFAULT = TaskProcessingSlaValue(30, 60)
    }
}
