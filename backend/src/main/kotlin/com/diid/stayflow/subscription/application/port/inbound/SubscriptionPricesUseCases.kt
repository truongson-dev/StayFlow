package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.UpdateSubscriptionPricesCommand
import com.diid.stayflow.subscription.application.result.PublicSubscriptionPricesResult
import com.diid.stayflow.subscription.application.result.SubscriptionPricesResult

interface ManageSubscriptionPricesUseCase {
    fun currentPrices(): List<SubscriptionPricesResult>

    fun preview(changes: List<UpdateSubscriptionPricesCommand>): List<SubscriptionPricesResult>

    fun update(changes: List<UpdateSubscriptionPricesCommand>): List<SubscriptionPricesResult>
}

fun interface ReadPublicSubscriptionPricesUseCase {
    fun publishedPrices(): List<PublicSubscriptionPricesResult>
}
