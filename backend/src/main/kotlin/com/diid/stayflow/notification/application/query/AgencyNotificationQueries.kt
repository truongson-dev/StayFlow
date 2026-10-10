package com.diid.stayflow.notification.application.query

import com.diid.stayflow.notification.application.command.NotificationActorInput

data class ListAgencyNotificationsQuery(
    val actor: NotificationActorInput,
    val unreadOnly: Boolean = false,
    val cursor: String? = null,
    val limit: Int = 30,
)

data class UnreadAgencyNotificationCountQuery(
    val actor: NotificationActorInput,
)
