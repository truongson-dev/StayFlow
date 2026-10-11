package com.diid.stayflow.notification.application.port.outbound
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.PushDevice
import java.time.Instant

fun interface PushWakeup {
    fun afterCommit()
}

data class PushNotificationDeliveryPolicy(
    val eligible: Boolean,
    val expiresAt: Instant? = null,
)

fun interface PushNotificationEligibility {
    fun eligible(
        accommodationId: String,
        requestId: String,
        staffId: String,
        kind: String,
    ): Boolean

    fun deliveryPolicy(
        accommodationId: String,
        requestId: String,
        staffId: String,
        kind: String,
    ): PushNotificationDeliveryPolicy = PushNotificationDeliveryPolicy(eligible(accommodationId, requestId, staffId, kind))
}

data class PushSendOutcome(
    val success: Boolean,
    val messageId: String? = null,
    val errorCode: String? = null,
    val permanent: Boolean = false,
    val invalidToken: Boolean = false,
)

fun interface AndroidPushTransport {
    fun send(
        intent: Notification,
        device: PushDevice,
    ): PushSendOutcome
}

fun interface RuntimeTelemetry {
    fun failed(
        stage: String,
        resourceId: String,
        code: String,
    )
}
