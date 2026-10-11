package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ReadTrialAgencyContextUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.result.TrialAgencyContextResult
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository

class ReadTrialAgencyContextService(
    private val work: SupportUnitOfWork,
    private val requests: TrialRequestRepository,
) : ReadTrialAgencyContextUseCase {
    override fun execute(
        id: String,
        lock: Boolean,
    ) = work.execute {
        requests.find(id, lock)?.let { TrialAgencyContextResult(it.claimedByAgencyId, it.status == TrialRequestStatus.CLAIMED) }
    }
}
