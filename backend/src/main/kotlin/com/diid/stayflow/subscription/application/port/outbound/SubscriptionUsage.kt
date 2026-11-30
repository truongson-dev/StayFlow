package com.diid.stayflow.subscription.application.port.outbound

import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage

interface SubscriptionUsage {
    fun owner(accommodationId: String): String

    fun read(accommodationId: String): SubscriptionPropertyUsage
}
