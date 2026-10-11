package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionRequestIdsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository

class ReadSubscriptionRequestIdsService(
    private val work: SubscriptionUnitOfWork,
    private val repository: SubscriptionRepository,
) : ReadSubscriptionRequestIdsUseCase {
    override fun execute(
        agencyId: String,
        accommodationIds: Set<String>,
    ) = work.execute { repository.requestIds(agencyId, accommodationIds) }
}
