package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery
import com.diid.stayflow.communication.application.port.outbound.CommunicationRoles

class AuthorizationCommunicationRolesAdapter(
    private val access: ReadStaffAccessUseCase,
) : CommunicationRoles {
    override fun read(
        staffId: String,
        accommodationId: String,
    ) = access.execute(ReadStaffAccessQuery(staffId, accommodationId))?.roleCodes ?: emptySet()
}
