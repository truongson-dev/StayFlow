package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.Instant
import java.time.temporal.ChronoUnit

class BusinessPolicy private constructor(
    val id: String,
    val accommodationId: String,
    val key: String,
    val value: BusinessPolicyValue,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        ConfigurationKind.BUSINESS_POLICY.requireKey(key)
        if (value.policyKey.key != key) invalid("Configuration value does not match its key")
        if (id.isBlank() ||
            accommodationId.isBlank()
        ) {
            invalid("Configuration identity is required")
        }
    }

    fun update(
        value: BusinessPolicyValue,
        now: Instant,
    ) = BusinessPolicy(id, accommodationId, key, value, createdAt, nextTimestamp(updatedAt, now))

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            value: BusinessPolicyValue,
            now: Instant,
        ): BusinessPolicy {
            val time = now.truncatedTo(ChronoUnit.MICROS)
            return BusinessPolicy(id, accommodationId, value.policyKey.key, value, time, time)
        }

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            key: String,
            value: BusinessPolicyValue,
            createdAt: Instant,
            updatedAt: Instant,
        ) = BusinessPolicy(id, accommodationId, key, value, createdAt, updatedAt)
    }
}
