package com.diid.stayflow.notification.adapter.inbound.scheduling

import com.diid.stayflow.notification.application.port.inbound.DispatchGuestWebPushUseCase
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled

class GuestWebPushSchedules(
    private val dispatch: DispatchGuestWebPushUseCase,
    private val enabled: Boolean,
) {
    @Scheduled(scheduler = "guestWebPushScheduler", fixedDelayString = "\${notification.guest-web-push.dispatch-delay-ms:2000}")
    fun dispatch() {
        if (!enabled) return
        try {
            dispatch.execute()
        } catch (failure: Exception) {
            LoggerFactory.getLogger(javaClass).warn("Guest push dispatch will retry: {}", failure.javaClass.simpleName)
        }
    }
}
