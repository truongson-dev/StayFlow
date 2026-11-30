package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyAssignments

class AgencyPropertyAssignmentsAdapter(
    private val lifecycle: AgencyClientLifecycleUseCase,
) : PropertyAgencyAssignments {
    override fun lockCreator(
        accountId: String,
        organizationId: String,
    ) = lifecycle.lockMember(accountId, organizationId)

    override fun created(
        accommodationId: String,
        accountId: String,
        organizationId: String,
    ) = lifecycle.acquired("ACCOMMODATION", accommodationId, accountId, organizationId)
}
