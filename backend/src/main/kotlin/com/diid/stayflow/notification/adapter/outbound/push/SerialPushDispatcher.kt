package com.diid.stayflow.notification.adapter.outbound.push
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase

/** One singleton is shared by after-commit wakeups and scheduled retries in this monolith. */
class SerialPushDispatcher(
    private val delegate: DispatchPushNotificationsUseCase,
) : DispatchPushNotificationsUseCase {
    @Synchronized override fun execute() {
        delegate.execute()
    }
}
