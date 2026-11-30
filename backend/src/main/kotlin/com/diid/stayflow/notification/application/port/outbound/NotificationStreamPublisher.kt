package com.diid.stayflow.notification.application.port.outbound

import com.diid.stayflow.notification.domain.model.NotificationRecipient

/** [accommodationId] is null for the Admin and Agency inboxes. */
fun interface NotificationStreamPublisher {
    fun publish(
        accommodationId: String?,
        recipient: NotificationRecipient,
    )
}
