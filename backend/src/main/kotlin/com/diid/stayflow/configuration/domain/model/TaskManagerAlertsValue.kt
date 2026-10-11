package com.diid.stayflow.configuration.domain.model

enum class TaskManagerAlertMode { ON_DUTY, ALL_ACTIVE_MANAGERS }

/** Extends notification recipients only, never grants off-shift task mutations. */
data class TaskManagerAlertsValue(
    val mode: TaskManagerAlertMode,
) : BusinessPolicyValue {
    override val policyKey get() = BusinessPolicyKey.TASK_MANAGER_ALERTS

    override fun fields(): Map<String, Any?> = linkedMapOf("mode" to mode.name)

    companion object {
        val DEFAULT = TaskManagerAlertsValue(TaskManagerAlertMode.ON_DUTY)
    }
}
