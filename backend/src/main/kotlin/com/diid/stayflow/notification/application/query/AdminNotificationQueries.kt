package com.diid.stayflow.notification.application.query

import com.diid.stayflow.notification.application.command.NotificationActorInput

data class ListAdminNotificationsQuery(
    val actor: NotificationActorInput,
    val unreadOnly: Boolean = false,
    val cursor: String? = null,
    val limit: Int = 30,
)

data class UnreadAdminNotificationCountQuery(
    val actor: NotificationActorInput,
)
