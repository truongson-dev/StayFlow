package com.diid.stayflow.notification.domain.model

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

class PushDevice private constructor(
    val id: String,
    val accommodationId: String,
    val recipientId: String,
    val deviceId: String,
    val token: String,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Push text language chosen by the device; independent of any other device of the same recipient. */
    val language: String = DEFAULT_LANGUAGE,
) {
    init {
        notificationRequire(
            id.isNotBlank() && recipientId.isNotBlank() && accommodationId.isNotBlank() && deviceId.isNotBlank(),
            NotificationFailureKind.INVALID_INPUT,
            "Device scope is required",
        )
        notificationRequire(
            deviceId.length <= 200 && (!active || (token.length in 20..4096 && token.none { it.isWhitespace() })),
            NotificationFailureKind.INVALID_INPUT,
            "Invalid Android device registration",
        )
        notificationRequire(
            language in LANGUAGES,
            NotificationFailureKind.INVALID_INPUT,
            "Push language must be vi, en or ko",
            params = mapOf("field" to "language"),
        )
    }

    fun revoke(now: Instant) = PushDevice(id, accommodationId, recipientId, deviceId, token, false, createdAt, now, language)

    override fun equals(other: Any?): Boolean =
        other is PushDevice &&
            id == other.id && accommodationId == other.accommodationId && recipientId == other.recipientId &&
            deviceId == other.deviceId && token == other.token && active == other.active &&
            createdAt == other.createdAt && updatedAt == other.updatedAt && language == other.language

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            accommodationId,
            recipientId,
            deviceId,
            token,
            active,
            createdAt,
            updatedAt,
            language,
        )

    companion object {
        const val DEFAULT_LANGUAGE = "vi"
        val LANGUAGES = setOf("vi", "en", "ko")

        fun register(
            id: String,
            accommodationId: String,
            recipientId: String,
            deviceId: String,
            token: String,
            now: Instant,
            language: String = DEFAULT_LANGUAGE,
        ): PushDevice = PushDevice(id, accommodationId, recipientId, deviceId, token, true, now, now, language)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            recipientId: String,
            deviceId: String,
            token: String,
            active: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
            language: String = DEFAULT_LANGUAGE,
        ): PushDevice = PushDevice(id, accommodationId, recipientId, deviceId, token, active, createdAt, updatedAt, language)
    }
}
