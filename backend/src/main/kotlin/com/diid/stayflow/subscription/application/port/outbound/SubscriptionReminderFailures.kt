package com.diid.stayflow.subscription.application.port.outbound

interface SubscriptionReminderFailures {
    /** Reports an expiry reminder that failed and is retried at the next tick. */
    fun expiry(failure: RuntimeException)

    /** Reports a period-ended lock notice that failed and is retried at the next tick. */
    fun lockNotice(failure: RuntimeException)
}
