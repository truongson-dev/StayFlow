package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueSubscriptionExpiringNotificationCommand

/** Internal Subscription contract; repeating an event id for the same Owner adds nothing. */
fun interface EnqueueSubscriptionExpiringNotificationUseCase {
    fun execute(command: EnqueueSubscriptionExpiringNotificationCommand)
}
