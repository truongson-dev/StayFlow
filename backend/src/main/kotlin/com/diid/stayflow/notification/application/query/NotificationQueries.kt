package com.diid.stayflow.notification.application.query
import com.diid.stayflow.notification.application.command.NotificationActorInput

data class ListNotificationsQuery(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val unreadOnly: Boolean = false,
    val cursor: String? = null,
    val limit: Int = 30,
    /** Kinds this client leaves to another app, e.g. the Extension leaves the phone-only guest QR hand-over out. */
    val excludeKinds: Set<String> = emptySet(),
)

data class UnreadNotificationCountQuery(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val excludeKinds: Set<String> = emptySet(),
)
