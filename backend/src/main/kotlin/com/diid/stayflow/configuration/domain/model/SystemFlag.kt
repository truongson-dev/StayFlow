package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.Instant
import java.time.temporal.ChronoUnit

class SystemFlag private constructor(
    val id: String,
    val accommodationId: String,
    val key: String,
    val enabled: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        ConfigurationKind.SYSTEM_FLAG.requireKey(key)
        if (id.isBlank() ||
            accommodationId.isBlank()
        ) {
            invalid("Configuration identity is required")
        }
    }

    fun update(
        enabled: Boolean,
        now: Instant,
    ) = SystemFlag(id, accommodationId, key, enabled, createdAt, nextTimestamp(updatedAt, now))

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            enabled: Boolean,
            now: Instant,
        ): SystemFlag {
            val time = now.truncatedTo(ChronoUnit.MICROS)
            return SystemFlag(id, accommodationId, ConfigurationKind.REMINDER_ENABLED_KEY, enabled, time, time)
        }

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            key: String,
            enabled: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = SystemFlag(id, accommodationId, key, enabled, createdAt, updatedAt)
    }
}
