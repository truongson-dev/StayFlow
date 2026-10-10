package com.diid.stayflow.subscription.adapter.inbound.scheduling

import com.diid.stayflow.subscription.application.port.inbound.RemindExpiringSubscriptionsUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** The lock itself needs no job (it is checked per request); this only sends the one-day reminder. */
@Component
@ConditionalOnProperty(name = ["subscription.expiry-reminder.enabled"], havingValue = "true", matchIfMissing = true)
class SubscriptionExpiryReminderScheduler(
    private val remind: RemindExpiringSubscriptionsUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        fixedDelayString = "\${subscription.expiry-reminder.delay-ms:300000}",
        initialDelayString = "\${subscription.expiry-reminder.delay-ms:300000}",
    )
    fun remind() {
        try {
            remind.execute()
        } catch (failure: RuntimeException) {
            logger.warn("Subscription expiry reminder batch failed; retrying at the next tick", failure)
        }
    }
}
