package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.SaveSubscriptionPlanCommand
import com.diid.stayflow.subscription.application.result.SubscriptionPlanResult

fun interface ManageSubscriptionPlansUseCase {
    fun save(command: SaveSubscriptionPlanCommand): SubscriptionPlanResult
}
