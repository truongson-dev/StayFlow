package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments

class AgencyTrialAssignmentsAdapter(
    private val lifecycle: AgencyClientLifecycleUseCase,
) : TrialAgencyAssignments {
    override fun lockClaimant(
        accountId: String,
        organizationId: String,
    ) = lifecycle.lockMember(accountId, organizationId)

    override fun claimed(
        trialId: String,
        accountId: String,
        organizationId: String,
    ) = lifecycle.acquired("TRIAL_REQUEST", trialId, accountId, organizationId)

    override fun released(trialId: String) = lifecycle.released("TRIAL_REQUEST", trialId)
}
