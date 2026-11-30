package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.agency.application.result.AgencyContactResult

/** Internal contact directory for other contexts: name, email and phone of active Agencies; inactive ones are left out. */
interface ReadAgencyContactsUseCase {
    fun execute(query: ReadAgencyContactsQuery): List<AgencyContactResult>
}
