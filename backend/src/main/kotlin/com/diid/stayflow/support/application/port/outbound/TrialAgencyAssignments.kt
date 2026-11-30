package com.diid.stayflow.support.application.port.outbound

interface TrialAgencyAssignments {
    fun lockClaimant(
        accountId: String,
        organizationId: String,
    )

    fun claimed(
        trialId: String,
        accountId: String,
        organizationId: String,
    )

    fun released(trialId: String)
}
