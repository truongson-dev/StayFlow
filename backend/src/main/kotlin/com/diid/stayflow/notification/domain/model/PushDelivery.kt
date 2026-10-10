package com.diid.stayflow.notification.domain.model

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

enum class PushDeliveryStatus {
    PENDING,
    SENT,
    FAILED,
}

class PushDelivery private constructor(
    val id: String,
    val notificationId: String,
    val deviceId: String,
    val status: PushDeliveryStatus,
    val attempts: Int,
    val providerMessageId: String?,
    val errorCode: String?,
    val updatedAt: Instant,
) {
    init {
        notificationRequire(attempts >= 0, NotificationFailureKind.INVALID_INPUT, "Attempt count cannot be negative")
    }

    fun succeeded(
        messageId: String?,
        now: Instant,
    ): PushDelivery {
        notificationRequire(
            status == PushDeliveryStatus.PENDING,
            NotificationFailureKind.CONFLICT,
            "Delivery is already complete",
        )
        return PushDelivery(id, notificationId, deviceId, PushDeliveryStatus.SENT, attempts + 1, messageId, null, now)
    }

    fun failed(
        code: String?,
        permanent: Boolean,
        now: Instant,
    ): PushDelivery {
        notificationRequire(
            status == PushDeliveryStatus.PENDING,
            NotificationFailureKind.CONFLICT,
            "Delivery is already complete",
        )
        return PushDelivery(
            id,
            notificationId,
            deviceId,
            if (permanent) PushDeliveryStatus.FAILED else PushDeliveryStatus.PENDING,
            attempts + 1,
            providerMessageId,
            code,
            now,
        )
    }

    override fun equals(other: Any?): Boolean =
        other is PushDelivery &&
            id == other.id && notificationId == other.notificationId && deviceId == other.deviceId && status == other.status &&
            attempts == other.attempts && providerMessageId == other.providerMessageId &&
            errorCode == other.errorCode && updatedAt == other.updatedAt

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            notificationId,
            deviceId,
            status,
            attempts,
            providerMessageId,
            errorCode,
            updatedAt,
        )

    companion object {
        fun enqueue(
            id: String,
            notificationId: String,
            deviceId: String,
            now: Instant,
        ): PushDelivery = PushDelivery(id, notificationId, deviceId, PushDeliveryStatus.PENDING, 0, null, null, now)

        internal fun rehydrate(
            id: String,
            notificationId: String,
            deviceId: String,
            status: PushDeliveryStatus,
            attempts: Int,
            providerMessageId: String?,
            errorCode: String?,
            updatedAt: Instant,
        ): PushDelivery = PushDelivery(id, notificationId, deviceId, status, attempts, providerMessageId, errorCode, updatedAt)
    }
}
