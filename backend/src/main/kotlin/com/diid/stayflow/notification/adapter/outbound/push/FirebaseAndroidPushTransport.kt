package com.diid.stayflow.notification.adapter.outbound.push
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.PushDevice
import com.fasterxml.jackson.databind.ObjectMapper
import com.google.auth.oauth2.GoogleCredentials
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.AndroidConfig
import com.google.firebase.messaging.AndroidNotification
import com.google.firebase.messaging.ApnsConfig
import com.google.firebase.messaging.Aps
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingException
import java.io.ByteArrayInputStream
import java.time.Clock
import java.time.Duration
import com.google.firebase.messaging.Message as FirebaseMessage
import com.google.firebase.messaging.Notification as FirebaseNotification

/** Provider exceptions are reduced to codes: never persist registration tokens or credential contents in errors. */
class FirebaseAndroidPushTransport(
    private val enabled: Boolean,
    private val credentialsJson: String,
    private val clock: Clock,
    private val dryRun: Boolean = false,
    /** Null sends the stored title and body unchanged. */
    private val text: LocalizedPushText? = null,
) : AndroidPushTransport,
    AutoCloseable {
    private var app: FirebaseApp? = null

    @Synchronized private fun messaging(): FirebaseMessaging {
        if (!enabled || credentialsJson.isBlank()) throw IllegalStateException("FCM_DISABLED")
        if (app == null) {
            val credentials = ByteArrayInputStream(credentialsJson.toByteArray(Charsets.UTF_8)).use { GoogleCredentials.fromStream(it) }
            app =
                FirebaseApp.initializeApp(
                    FirebaseOptions
                        .builder()
                        .setCredentials(credentials)
                        .setConnectTimeout(3000)
                        .setReadTimeout(5000)
                        .build(),
                    "stayflow-" + java.util.UUID.randomUUID(),
                )
        }
        return FirebaseMessaging.getInstance(app)
    }

    fun message(
        intent: Notification,
        device: PushDevice,
    ): FirebaseMessage {
        val localized = text?.render(intent, device.language) ?: PushText(intent.title, intent.body)
        return FirebaseMessage
            .builder()
            .setToken(device.token)
            .setNotification(
                FirebaseNotification
                    .builder()
                    .setTitle(preview(localized.title, 200))
                    .setBody(preview(localized.body, 1500))
                    .build(),
            ).putAllData(data(intent))
            .setAndroidConfig(
                AndroidConfig
                    .builder()
                    .setPriority(AndroidConfig.Priority.HIGH)
                    .setTtl(
                        // FCM accepts at most 28 days; longer business SLAs retain their own persisted deadline.
                        Duration.between(clock.instant(), intent.expiresAt).coerceIn(Duration.ZERO, Duration.ofDays(28)).toMillis(),
                    ).setNotification(
                        AndroidNotification
                            .builder()
                            .setChannelId("staff-notifications")
                            .setTag(intent.eventId)
                            .build(),
                    ).build(),
            ).setApnsConfig(
                ApnsConfig
                    .builder()
                    .putHeader("apns-push-type", "alert")
                    .putHeader("apns-priority", "10")
                    .putHeader("apns-expiration", intent.expiresAt.epochSecond.toString())
                    .setAps(Aps.builder().setSound("default").build())
                    .build(),
            ).build()
    }

    /** Adds `params` as a JSON string only while the whole data payload stays within the FCM budget. */
    private fun data(intent: Notification): Map<String, String> {
        val base = baseData(intent)
        val params = intent.params.takeIf { it.isNotEmpty() }?.let(JSON::writeValueAsString) ?: return base
        return if (size(base) + params.toByteArray(Charsets.UTF_8).size <= DATA_LIMIT_BYTES) base + ("params" to params) else base
    }

    private fun size(data: Map<String, String>) = data.values.sumOf { it.toByteArray(Charsets.UTF_8).size }

    private fun baseData(intent: Notification): Map<String, String> =
        buildMap {
            put("notificationId", intent.id)
            put(
                if (intent.audience ==
                    NotificationAudience.OWNER
                ) {
                    "ownerId"
                } else {
                    "staffId"
                },
                intent.recipientId,
            )
            put("eventId", intent.eventId)
            put("kind", intent.kind)
            put("accommodationId", intent.accommodationId)
            intent.requestId?.let { put("requestId", it) }
            intent.channelId?.let { put("channelId", it) }
            intent.messageId?.let { put("messageId", it) }
            intent.processId?.let { put("processId", it) }
        }

    private fun preview(
        text: String,
        limit: Int,
    ): String {
        val out = StringBuilder()
        var bytes = 0
        for (cp in text.codePoints().toArray()) {
            val part = String(Character.toChars(cp))
            val size = part.toByteArray(Charsets.UTF_8).size
            if (bytes +
                size >
                limit
            ) {
                break
            }
            out.append(part)
            bytes += size
        }
        return out.toString()
    }

    override fun send(
        intent: Notification,
        device: PushDevice,
    ): PushSendOutcome {
        if (size(baseData(intent)) > DATA_LIMIT_BYTES) {
            return PushSendOutcome(false, errorCode = "PAYLOAD_TOO_LARGE", permanent = true)
        }
        if (!enabled || credentialsJson.isBlank()) return PushSendOutcome(false, errorCode = "FCM_NOT_CONFIGURED")
        return try {
            PushSendOutcome(true, messaging().send(message(intent, device), dryRun))
        } catch (e: FirebaseMessagingException) {
            val code = e.messagingErrorCode?.name ?: "FCM_PROVIDER_ERROR"
            PushSendOutcome(
                false,
                errorCode = code,
                permanent = code in setOf("UNREGISTERED", "SENDER_ID_MISMATCH", "INVALID_ARGUMENT"),
                invalidToken =
                    code in setOf("UNREGISTERED", "SENDER_ID_MISMATCH"),
            )
        } catch (_: Exception) {
            PushSendOutcome(false, errorCode = "FCM_PROVIDER_UNAVAILABLE")
        }
    }

    override fun close() {
        app?.delete()
        app = null
    }

    private companion object {
        const val DATA_LIMIT_BYTES = 1500
        val JSON = ObjectMapper()
    }
}
