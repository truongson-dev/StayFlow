package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyMemberResult

fun interface ListAgencyMembersUseCase {
    fun execute(organizationId: String): List<AgencyMemberResult>
}
