package com.diid.stayflow.subscription.application.port.outbound

interface SubscriptionUnitOfWork {
    fun <T> execute(block: () -> T): T
}
