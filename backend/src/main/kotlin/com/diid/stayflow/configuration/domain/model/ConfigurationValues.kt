package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.Instant
import java.time.temporal.ChronoUnit

enum class ConfigurationKind(
    val permissionResource: String,
) {
    BUSINESS_POLICY("business_policy"),
    SYSTEM_FLAG("system_flag"),
    ;

    /** Supported keys in catalog order; the first key is the collection's primary entry. */
    val keys: List<String>
        get() =
            when (this) {
                BUSINESS_POLICY -> BusinessPolicyKey.entries.map(BusinessPolicyKey::key)
                SYSTEM_FLAG -> listOf(REMINDER_ENABLED_KEY)
            }

    val primaryKey: String get() = keys.first()

    fun requireKey(key: String) {
        if (key !in keys) invalid("Unknown configuration key")
    }

    companion object {
        const val REMINDER_ENABLED_KEY = "task.sla.reminder_enabled"
    }
}

enum class ConfigurationOperation {
    CREATE,
    UPDATE,
    DELETE,
}

sealed interface ConfigurationValue

data class TaskSlaValue(
    val reminderMinutes: Int,
    val escalationMinutes: Int,
) : BusinessPolicyValue {
    init {
        if (reminderMinutes <= 0 || reminderMinutes >= escalationMinutes) {
            invalid("Require 0 < reminderMinutes < escalationMinutes", "CONFIGURATION_SLA_INVALID")
        }
    }

    override val policyKey get() = BusinessPolicyKey.TASK_SLA

    override fun fields(): Map<String, Any?> = linkedMapOf("reminderMinutes" to reminderMinutes, "escalationMinutes" to escalationMinutes)

    companion object {
        val DEFAULT = TaskSlaValue(5, 10)
    }
}

data class ReminderEnabledValue(
    val enabled: Boolean,
) : ConfigurationValue

internal fun nextTimestamp(
    previous: Instant,
    now: Instant,
): Instant = maxOf(now.truncatedTo(ChronoUnit.MICROS), previous.plusNanos(1_000))
