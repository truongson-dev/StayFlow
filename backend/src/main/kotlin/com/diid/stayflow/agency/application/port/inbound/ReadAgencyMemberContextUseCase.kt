package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyMemberContextResult

/** Internal lookup with no authorization recursion. Caller must retain the personal actor ID. */
fun interface ReadAgencyMemberContextUseCase {
    fun execute(accountId: String): AgencyMemberContextResult?
}
