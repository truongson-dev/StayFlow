package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult
import com.diid.stayflow.subscription.application.result.SubscriptionQuoteResult

interface SelectSubscriptionUseCase {
    fun quote(command: SelectSubscriptionCommand): SubscriptionQuoteResult

    fun select(command: SelectSubscriptionCommand): OwnerSubscriptionResult
}
