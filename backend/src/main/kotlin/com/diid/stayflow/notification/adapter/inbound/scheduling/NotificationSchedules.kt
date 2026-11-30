package com.diid.stayflow.notification.adapter.inbound.scheduling
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.PulseNotificationStreamsUseCase
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled

class NotificationSchedules(
    private val push: DispatchPushNotificationsUseCase,
    private val streams: PulseNotificationStreamsUseCase,
    private val enabled: Boolean,
) {
    @Scheduled(scheduler = "notificationRuntimeScheduler", fixedDelayString = "\${notification.push.retry-delay-ms:10000}")
    fun dispatch() {
        if (enabled) {
            try {
                push.execute()
            } catch (failure: Exception) {
                LoggerFactory.getLogger(javaClass).warn("Push dispatch will retry: {}", failure.javaClass.simpleName)
            }
        }
    }

    @Scheduled(scheduler = "notificationRuntimeScheduler", fixedDelayString = "\${notification.stream.heartbeat-delay-ms:15000}")
    fun heartbeat() {
        streams.execute()
    }
}
