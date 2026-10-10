package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyMemberContextResult

/** Active individual members of the requested organizations, keyed by account id. */
fun interface ListAgencyMemberContextsUseCase {
    fun execute(organizationIds: Set<String>): Map<String, AgencyMemberContextResult>
}
