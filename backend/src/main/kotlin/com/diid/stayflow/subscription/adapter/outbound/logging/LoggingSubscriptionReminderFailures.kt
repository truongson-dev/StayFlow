package com.diid.stayflow.subscription.adapter.outbound.logging

import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderFailures
import org.slf4j.LoggerFactory

/** One WARN per subscription reminder or lock notice that failed, with the failure. */
class LoggingSubscriptionReminderFailures : SubscriptionReminderFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun expiry(failure: RuntimeException) {
        logger.warn("Subscription expiry reminder failed; retrying at the next tick", failure)
    }

    override fun lockNotice(failure: RuntimeException) {
        logger.warn("Subscription lock notice failed; retrying at the next tick", failure)
    }
}
