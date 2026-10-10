package com.diid.stayflow.notification.application.command
import com.diid.stayflow.notification.application.command.NotificationActorInput
import java.time.Instant

data class RegisterPushDeviceCommand(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val deviceId: String,
    val token: String,
    /** vi, en or ko; null keeps an existing device's language and defaults a new device to vi. */
    val language: String? = null,
)

data class RevokePushDeviceCommand(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val deviceId: String,
)

data class EnqueueStaffNotificationCommand(
    val accommodationId: String,
    val requestId: String,
    val eventId: String,
    val kind: String,
    val staffIds: Set<String>,
    val title: String,
    val body: String,
    val expiresAt: Instant,
    /** Flat values for localized push and inbox text; see the backend README for the shape per kind. */
    val params: Map<String, Any> = emptyMap(),
)

/** The task moved to the room [roomCode] (null: a room Property no longer knows): its notices name that room. */
data class RelocateTaskNotificationsCommand(
    val accommodationId: String,
    val requestId: String,
    val roomCode: String?,
)

/** [finished]: the task is over, so every notice of it is resolved, not only the offers. */
data class CancelTaskNotificationsCommand(
    val accommodationId: String,
    val requestId: String,
    val kinds: Set<String> = emptySet(),
    val finished: Boolean = false,
)
