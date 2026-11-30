package com.diid.stayflow.agency.adapter.inbound.web.mapper

import com.diid.stayflow.agency.adapter.inbound.web.response.AgencyOrganizationResponse
import com.diid.stayflow.agency.application.result.AgencyOrganizationResult

class AgencyWebMapper {
    fun page(result: com.diid.stayflow.agency.application.result.AgencyPage<AgencyOrganizationResult>) =
        com.diid.stayflow.agency.adapter.inbound.web.response.AgencyPageResponse(
            result.items.map(::response),
            result.page,
            result.size,
            result.hasNext,
        )

    fun response(result: AgencyOrganizationResult) =
        AgencyOrganizationResponse(
            result.id,
            result.name,
            result.email,
            result.phone,
            result.active,
            result.createdAt,
            result.updatedAt,
            result.usesExistingLogin,
        )
}
