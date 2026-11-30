package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ReadVisibleTrialIdsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.model.TrialRequestFilter
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository

class ReadVisibleTrialIdsService(
    private val work: SupportUnitOfWork,
    private val access: TrialRequestAccess,
    private val requests: TrialRequestRepository,
) : ReadVisibleTrialIdsUseCase {
    override fun execute() =
        work.execute {
            val actor = access.actor(SupportCapability.TRIAL_READ)
            requests.visibleIds(TrialRequestFilter(viewer = actor.scopeSender, allowedIds = actor.agencyTrialRequestIds))
        }
}
