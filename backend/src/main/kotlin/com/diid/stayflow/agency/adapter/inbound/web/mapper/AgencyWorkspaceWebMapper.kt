package com.diid.stayflow.agency.adapter.inbound.web.mapper

import com.diid.stayflow.agency.adapter.inbound.web.response.AgencyMemberResponse
import com.diid.stayflow.agency.adapter.inbound.web.response.AgencyWorkspaceResponse
import com.diid.stayflow.agency.application.result.AgencyWorkspaceResult

class AgencyWorkspaceWebMapper {
    fun member(it: com.diid.stayflow.agency.application.result.AgencyMemberResult) =
        AgencyMemberResponse(
            it.id,
            it.accountId,
            it.name,
            it.email,
            it.administrator,
            it.active,
            it.joinedAt,
            it.role,
            it.phone,
            it.updatedAt,
            it.usesExistingLogin,
        )

    fun response(value: AgencyWorkspaceResult) =
        AgencyWorkspaceResponse(
            value.organizationId,
            value.name,
            value.currentMembershipId,
            value.canManage,
            value.canAssign,
            value.members.map(::member),
        )
}
