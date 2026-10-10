package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.AssignSubscriptionCommand
import com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult
import com.diid.stayflow.subscription.application.result.SubscriptionConfigurationResult

interface ManageOwnerSubscriptionsUseCase {
    fun list(accommodationId: String? = null): List<OwnerSubscriptionResult>

    fun configuration(accommodationIds: List<String>): SubscriptionConfigurationResult

    fun assign(command: AssignSubscriptionCommand): OwnerSubscriptionResult
}
