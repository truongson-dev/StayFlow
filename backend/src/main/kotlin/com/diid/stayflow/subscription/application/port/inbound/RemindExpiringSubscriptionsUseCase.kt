package com.diid.stayflow.subscription.application.port.inbound

/** Scheduler contract: remind once for every subscription period ending within a day; returns how many were reminded. */
fun interface RemindExpiringSubscriptionsUseCase {
    fun execute(): Int
}
